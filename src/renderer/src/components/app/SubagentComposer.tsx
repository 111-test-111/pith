import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useI18n } from '@/i18n'
import type { PiStore } from '@/state/pi-store'
import type { ChildComposerDraft } from '@/state/composer-draft'
import type { ModelDTO, PromptPayload, SubagentRunDTO, SubagentRunRefDTO } from '../../../../shared/types'
import type { VisionErrorDTO } from '../../../../shared/vision'
import { Composer } from './Composer'

export function SubagentComposer({ store, models, draft, onSent, onOpenParent, escapeStopsRun = false }: {
  store: PiStore
  models: readonly ModelDTO[]
  draft?: ChildComposerDraft
  onSent: (path: string) => void
  onOpenParent?: (path: string) => void
  escapeStopsRun?: boolean
}) {
  const { t } = useI18n()
  const shell = useSyncExternalStore(store.subscribe, store.getShell)
  const { sessionPath, sessionId, subagentParentPath, subagentRun } = shell
  const [rosterRun, setRosterRun] = useState<SubagentRunRefDTO | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<'send' | 'abort' | VisionErrorDTO | null>(null)
  const [modelChoice, setModelChoice] = useState<ChildComposerDraft['modelChoice']>(() => draft?.modelChoice ?? null)
  const sendingRef = useRef(false)
  const main = onOpenParent !== undefined
  const run = rosterRun && rosterRun.seq >= (subagentRun?.seq ?? -1) ? rosterRun : subagentRun

  useEffect(() => {
    if (!subagentParentPath || !sessionPath) return
    let active = true
    const update = (runs: readonly SubagentRunDTO[]) => {
      if (!active) return
      const latest = runs.find((candidate) => candidate.sessionPath === sessionPath && candidate.sessionId === sessionId)
      if (!latest) return
      setRosterRun((current) => current && current.seq >= latest.seq
        ? current
        : { runId: latest.runId, status: latest.status, seq: latest.seq, model: latest.model })
    }
    const off = window.pi.onEvent((event) => {
      if (event.type === 'subagents_update' && event.sessionPath === subagentParentPath) update(event.subagents ?? [])
    })
    // The parent roster can change between a child snapshot and this mount.
    void window.pi.listSubagents(subagentParentPath).then(update).catch(() => {})
    return () => { active = false; off() }
  }, [sessionId, sessionPath, subagentParentPath])

  const busy = run?.status === 'running'
  const selectedModel = modelChoice && modelChoice.runId === run?.runId && !busy ? modelChoice.model : null
  const activeModelKey = run?.model ?? (shell.model ? `${shell.model.providerId}/${shell.model.id}` : null)
  const model = selectedModel ?? models.find(entry => `${entry.providerId}/${entry.id}` === activeModelKey) ?? null
  const contextWindow = selectedModel?.contextWindow
  const usage = shell.contextUsage
  const contextUsage = usage && contextWindow
    ? { ...usage, contextWindow, percent: usage.tokens === null ? null : usage.tokens / contextWindow * 100 }
    : usage

  const send = async ({ text, images, files }: Pick<PromptPayload, 'text' | 'images' | 'files'>): Promise<boolean> => {
    if (!sessionPath || !run || sendingRef.current) return false
    sendingRef.current = true
    setSending(true)
    setError(null)
    try {
      const result = await window.pi.subagentAction({
        action: 'send',
        childPath: sessionPath,
        expectedRunId: run.runId,
        message: text,
        ...(images.length ? { images } : {}),
        ...(files.length ? { files } : {}),
        ...(selectedModel ? { model: { providerId: selectedModel.providerId, id: selectedModel.id } } : {})
      })
      if (result && !result.accepted) {
        setError(result.visionError ?? 'send')
        return false
      }
      onSent(sessionPath)
      return true
    } catch {
      setError('send')
      return false
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  const runId = run?.runId
  const canStop = busy && !!subagentParentPath
  const stop = useCallback(async () => {
    if (!canStop || !subagentParentPath || !sessionId || !runId) return
    try {
      await window.pi.subagentAction({
        action: 'abort', sessionPath: subagentParentPath, sessionId, expectedRunId: runId
      })
    } catch {
      setError('abort')
    }
  }, [canStop, runId, sessionId, subagentParentPath])
  return (
    <Composer
      sessionPath={sessionPath}
      approval={error ? (
        <p role="alert" className="mb-2 text-xs text-destructive">
          {typeof error === 'string'
            ? t(error === 'send' ? 'subagent.messageFailed' : 'subagent.operationFailed')
            : t(`vision.error.${error.code}`, { model: error.model ?? '', detail: error.detail ?? '' })}
        </p>
      ) : undefined}
      auxiliary={{
        kind: 'subagent',
        main,
        submitDisabled: !run || sending,
        modelKey: activeModelKey,
        draft: draft?.input ?? store.composerDraftFor(sessionPath),
        onStop: canStop ? stop : undefined,
        onOpenParent: onOpenParent && subagentParentPath ? () => onOpenParent(subagentParentPath) : undefined
      }}
      models={models}
      model={model}
      thinkingLevel={shell.thinkingLevel}
      availableThinkingLevels={shell.availableThinkingLevels}
      busy={busy}
      initializing={shell.initializing}
      queued={shell.queue}
      contextUsage={contextUsage}
      escapeStopsRun={main && escapeStopsRun}
      onSend={send}
      onQueue={send}
      onModelChange={(next) => {
        if (!run || busy || sendingRef.current) return
        const choice = `${next.providerId}/${next.id}` === activeModelKey ? null : { runId: run.runId, model: next }
        if (draft) draft.modelChoice = choice
        setModelChoice(choice)
      }}
    />
  )
}
