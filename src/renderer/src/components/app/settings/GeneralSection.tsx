import { useState } from 'react'
import { BASH_DEFAULT_MAX_WAIT_MS, BASH_MIN_WAIT_MS, BASH_MAX_WAIT_MS, DEFAULT_SANDBOX_MODE, type SandboxMode, type StartupSessionMode } from '../../../../../shared/types'
import { DEFAULT_HISTORY_EVIDENCE, DEFAULT_HISTORY_MODE, HISTORY_MODES, isHistoryMode } from '../../../../../shared/history'
import { TOOL_PRESETS, isToolPreset } from '../../../../../shared/tool-preset'
import { ASK_USER_DEFAULT_TIMEOUT_S, ASK_USER_MAX_TIMEOUT_S, ASK_USER_MIN_TIMEOUT_S, clampAskUserTimeoutSeconds } from '../../../../../shared/ask-user'
import { RESPONSE_TIMEOUT_DEFAULT_S, RESPONSE_TIMEOUT_MAX_S, RESPONSE_TIMEOUT_MIN_S, clampResponseTimeoutSeconds } from '../../../../../shared/response-timeout'
import { Button } from '@/components/motion/button'
import { Input } from '@/components/motion/input'
import { Checkbox } from '@/components/motion/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/motion/radio'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/motion/select'
import { useI18n } from '@/i18n'
import { useOpenWebLink } from '@/lib/browser/open-link'
import { FileText, FolderOpen } from '@/lib/icons'
import { applyGeneralSettings, useGeneralSettings } from '@/lib/general-settings'
import { setOfficePreviewEnabled, useOfficePreviewEnabled } from '@/lib/office-preview-setting'
import { useStreamingBehavior, type StreamingBehavior } from '@/lib/streaming-behavior'
import { useToast } from '../ToastProvider'
import { SettingsGroup, SettingsRow } from './SettingsRow'

/** One decimal place — the wait threshold's own resolution (step 0.1s). */
const formatSeconds = (ms: number) => (ms / 1000).toFixed(1)

/** A seconds field: digits only, at most one dot, never a second decimal. */
function sanitizeSeconds(raw: string) {
  const cleaned = raw.replace(/[^0-9.]/g, '')
  const [head, ...rest] = cleaned.split('.')
  return rest.length ? `${head}.${rest.join('')}` : head
}

/** App behavior and data: session behavior, timeouts, security, storage, about. */
export function GeneralSection() {
  const { t } = useI18n()
  const openWebLink = useOpenWebLink()
  const toast = useToast()
  const { settings, loading: loadingChatSettings } = useGeneralSettings()
  const {
    agentStoragePaths, version, sandbox,
    startup = 'resume', autoNameSessions = true, composerPredictions = false,
    newChatToolPreset: preset = 'general', referenceLargeFiles = true, historyEvidence = DEFAULT_HISTORY_EVIDENCE,
    historyMode = DEFAULT_HISTORY_MODE, allowMidRunChanges = false,
    bashMaxWaitMs: savedWait = BASH_DEFAULT_MAX_WAIT_MS,
    askUserTimeoutSeconds: savedAskTimeout = ASK_USER_DEFAULT_TIMEOUT_S,
    responseTimeoutSeconds: savedResponseTimeout = RESPONSE_TIMEOUT_DEFAULT_S,
    sandboxMode = DEFAULT_SANDBOX_MODE, debugEnabled = false, checkpointsEnabled: checkpoints = true
  } = settings
  const openStoragePath = async (path: string | undefined) => {
    if (!path) return
    try {
      if (!await window.pi.openPath(path)) return
    } catch { /* IPC errors use the same feedback as a failed system open. */ }
    toast.error({ title: t('files.actionError') })
  }
  const [waitSecondsDraft, setWaitSeconds] = useState<string | null>(null)
  const waitSeconds = waitSecondsDraft ?? formatSeconds(savedWait)
  const [savingWait, setSavingWait] = useState(false)
  const [waitError, setWaitError] = useState(false)
  const waitMs = Math.round(Number(waitSeconds) * 1000)
  const validWait = waitSeconds.trim() !== '' && Number.isFinite(waitMs) && waitMs >= BASH_MIN_WAIT_MS && waitMs <= BASH_MAX_WAIT_MS
  // The field is free text while it has focus; leaving it clamps into range, so
  // a typed 999 or an empty box can never reach the setter.
  const clampWaitSeconds = (raw: string) => {
    const trimmed = raw.trim()
    // `Number('')` is 0, which would look like a below-range entry; an empty
    // field means “no answer”, so it goes back to the saved value.
    const parsed = trimmed === '' ? Number.NaN : Number(trimmed)
    if (!Number.isFinite(parsed)) return formatSeconds(savedWait)
    const ms = Math.min(BASH_MAX_WAIT_MS, Math.max(BASH_MIN_WAIT_MS, Math.round(parsed * 1000)))
    return formatSeconds(ms)
  }
  const saveWait = async () => {
    if (!validWait) return
    setSavingWait(true)
    try {
      const value = await window.pi.setBashMaxWaitMs(waitMs)
      applyGeneralSettings({ bashMaxWaitMs: value })
      setWaitSeconds(null)
      setWaitError(false)
    } catch { setWaitError(true) }
    finally { setSavingWait(false) }
  }
  // ask_user_question auto-settle deadline: whole seconds (the field caps its
  // own digits, the setter enforces the documented range).
  const [askTimeoutDraft, setAskTimeout] = useState<string | null>(null)
  const askTimeout = askTimeoutDraft ?? String(savedAskTimeout)
  const [savingAskTimeout, setSavingAskTimeout] = useState(false)
  const [askTimeoutError, setAskTimeoutError] = useState(false)
  const askTimeoutValue = Number(askTimeout)
  const validAskTimeout = askTimeout.trim() !== ''
    && Number.isInteger(askTimeoutValue)
    && askTimeoutValue >= ASK_USER_MIN_TIMEOUT_S
    && askTimeoutValue <= ASK_USER_MAX_TIMEOUT_S
  // Digits only while typing; leaving the field clamps into range, so an empty
  // box or a typed 99999 can never reach the setter.
  const clampAskTimeout = (raw: string) => {
    const parsed = raw.trim() === '' ? Number.NaN : Number(raw)
    return String(clampAskUserTimeoutSeconds(parsed))
  }
  const saveAskTimeout = async () => {
    if (!validAskTimeout) return
    setSavingAskTimeout(true)
    try {
      const value = await window.pi.setAskUserTimeoutSeconds(askTimeoutValue)
      applyGeneralSettings({ askUserTimeoutSeconds: value })
      setAskTimeout(null)
      setAskTimeoutError(false)
    } catch { setAskTimeoutError(true) }
    finally { setSavingAskTimeout(false) }
  }
  // Provider request timeout: how long a model request may go unanswered
  // before the SDK fails it as a timeout and retries.
  const [responseTimeoutDraft, setResponseTimeout] = useState<string | null>(null)
  const responseTimeout = responseTimeoutDraft ?? String(savedResponseTimeout)
  const [savingResponseTimeout, setSavingResponseTimeout] = useState(false)
  const [responseTimeoutError, setResponseTimeoutError] = useState(false)
  const responseTimeoutValue = Number(responseTimeout)
  const validResponseTimeout = responseTimeout.trim() !== ''
    && Number.isInteger(responseTimeoutValue)
    && responseTimeoutValue >= RESPONSE_TIMEOUT_MIN_S
    && responseTimeoutValue <= RESPONSE_TIMEOUT_MAX_S
  const clampResponseTimeout = (raw: string) => {
    const parsed = raw.trim() === '' ? Number.NaN : Number(raw)
    return String(clampResponseTimeoutSeconds(parsed))
  }
  const saveResponseTimeout = async () => {
    if (!validResponseTimeout) return
    setSavingResponseTimeout(true)
    try {
      const value = await window.pi.setResponseTimeoutSeconds(responseTimeoutValue)
      applyGeneralSettings({ responseTimeoutSeconds: value })
      setResponseTimeout(null)
      setResponseTimeoutError(false)
    } catch { setResponseTimeoutError(true) }
    finally { setSavingResponseTimeout(false) }
  }
  const [checkpointError, setCheckpointError] = useState(false)
  const [savingCheckpoints, setSavingCheckpoints] = useState(false)
  // DAP debugger: one switch joins/leaves the active tool set in every session.
  const [savingDebug, setSavingDebug] = useState(false)
  const [debugError, setDebugError] = useState(false)
  const [savingStartup, setSavingStartup] = useState(false)
  const [startupError, setStartupError] = useState(false)
  const [savingAutoName, setSavingAutoName] = useState(false)
  const [autoNameError, setAutoNameError] = useState(false)
  const [savingComposerPredictions, setSavingComposerPredictions] = useState(false)
  const [composerPredictionsError, setComposerPredictionsError] = useState(false)
  const [presetState, setPresetState] = useState<'idle' | 'saving' | 'failed'>('idle')
  const [referenceState, setReferenceState] = useState<'idle' | 'saving' | 'failed'>('idle')
  const savePreset = async (next: string) => {
    if (!isToolPreset(next)) return
    setPresetState('saving')
    try {
      applyGeneralSettings({ newChatToolPreset: await window.pi.setNewChatToolPreset(next) })
      setPresetState('idle')
    } catch {
      setPresetState('failed')
    }
  }

  const [historyState, setHistoryState] = useState<'idle' | 'saving' | 'failed'>('idle')
  const saveHistory = async (next: boolean | string) => {
    if (typeof next !== 'boolean' && !isHistoryMode(next)) return
    setHistoryState('saving')
    try {
      applyGeneralSettings(typeof next === 'boolean'
        ? { historyEvidence: await window.pi.setHistoryEvidence(next) }
        : { historyMode: await window.pi.setHistoryMode(next) })
      setHistoryState('idle')
    } catch { setHistoryState('failed') }
  }

  const toggleFileReferences = async (next: boolean) => {
    setReferenceState('saving')
    try {
      applyGeneralSettings({ referenceLargeFiles: await window.pi.setReferenceLargeFiles(next) })
      setReferenceState('idle')
    } catch {
      setReferenceState('failed')
    }
  }

  // The preview subscription can be cold when no Office document is open.
  const officePreviewEnabled = useOfficePreviewEnabled() ?? settings.officePreviewEnabled
  const [savingOfficePreview, setSavingOfficePreview] = useState(false)
  const [officePreviewError, setOfficePreviewError] = useState(false)
  // DSH file sandbox: the mode is read from appInfo and applied through the
  // setter; the status below it says what this host can actually enforce.
  const [savingSandbox, setSavingSandbox] = useState(false)
  const [sandboxError, setSandboxError] = useState(false)
  const applySandboxMode = (mode: SandboxMode) => {
    setSavingSandbox(true)
    setSandboxError(false)
    void window.pi
      .setSandboxMode(mode)
      .then(async (saved) => {
        applyGeneralSettings({ sandboxMode: saved, sandbox: undefined })
        // Re-read only the status; other preferences may have changed meanwhile.
        const { sandbox } = await window.pi.appInfo()
        applyGeneralSettings({ sandbox })
      })
      .catch(() => setSandboxError(true))
      .finally(() => setSavingSandbox(false))
  }
  // Mid-run switches: the composer's model and permission pickers stay usable
  // while a run streams. Persisted app-wide and read live by main's guards.
  const [savingMidRunChanges, setSavingMidRunChanges] = useState(false)
  const [midRunChangesError, setMidRunChangesError] = useState(false)
  // Subagent delegation settings (switch + concurrency) live in the
  // Subagents section, beside the profiles they govern.
  // Same module store the Composer reads — a change here applies immediately.
  const [behavior, setBehavior] = useStreamingBehavior()

  return (
    <div className="space-y-10">
      <SettingsGroup title={t('settings.sessionGroup')}>
        <SettingsRow
          label={t('settings.startupSession')}
          description={t('settings.startupSessionDesc')}
        >
          <RadioGroup
            orientation="horizontal"
            value={startup}
            onValueChange={(next) => {
              const mode = next as StartupSessionMode
              setSavingStartup(true)
              setStartupError(false)
              void window.pi
                .setStartup(mode)
                .then(startup => applyGeneralSettings({ startup }), () => setStartupError(true))
                .finally(() => setSavingStartup(false))
            }}
            className="gap-4"
          >
            <RadioGroupItem value="resume" disabled={savingStartup} label={t('settings.startupResume')} />
            <RadioGroupItem value="new" disabled={savingStartup} label={t('settings.startupNew')} />
          </RadioGroup>
        </SettingsRow>
        {startupError ? (
          <p role="alert" className="pb-3 text-xs text-destructive">
            {t('settings.startupFailed')}
          </p>
        ) : null}
        <SettingsRow label={t('settings.autoNameSessions')} description={t('settings.autoNameSessionsDesc')}>
          <Checkbox
            mark="square"
            checked={autoNameSessions}
            disabled={savingAutoName}
            aria-label={t('settings.autoNameSessions')}
            onCheckedChange={value => {
              setSavingAutoName(true)
              setAutoNameError(false)
              void window.pi.setAutoNameSessions(value === true)
                .then(autoNameSessions => applyGeneralSettings({ autoNameSessions }), () => setAutoNameError(true))
                .finally(() => setSavingAutoName(false))
            }}
          />
        </SettingsRow>
        {autoNameError ? <p role="alert" className="pb-3 text-xs text-destructive">{t('settings.autoNameSessionsFailed')}</p> : null}
        <SettingsRow label={t('settings.composerPredictions')} description={t('settings.composerPredictionsDesc')}>
          <Checkbox
            mark="square"
            checked={composerPredictions}
            disabled={savingComposerPredictions}
            aria-label={t('settings.composerPredictions')}
            onCheckedChange={value => {
              setSavingComposerPredictions(true)
              setComposerPredictionsError(false)
              void window.pi.setComposerPredictions(value === true)
                .then(composerPredictions => applyGeneralSettings({ composerPredictions }), () => setComposerPredictionsError(true))
                .finally(() => setSavingComposerPredictions(false))
            }}
          />
        </SettingsRow>
        {composerPredictionsError ? <p role="alert" className="pb-3 text-xs text-destructive">{t('settings.composerPredictionsFailed')}</p> : null}
        <SettingsRow
          label={t('settings.toolPreset')}
          description={<>{t(`settings.toolPreset.${preset}Desc`)} {t('settings.toolPresetDesc')}</>}
        >
          <Select value={preset} onValueChange={savePreset} disabled={loadingChatSettings || presetState === 'saving'}>
            <SelectTrigger aria-label={t('settings.toolPreset')} className="w-40">
              {t(`settings.toolPreset.${preset}`)}
            </SelectTrigger>
            <SelectContent portal className="w-40">
              {TOOL_PRESETS.map(name => (
                <SelectItem key={name} value={name}>{t(`settings.toolPreset.${name}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsRow>
        {presetState === 'failed' && <p role="alert" className="pb-3 text-xs text-destructive">{t('settings.toolPresetFailed')}</p>}
        <SettingsRow label={t('settings.referenceLargeFiles')} description={t('settings.referenceLargeFilesDesc')}>
          <Checkbox
            mark="square"
            checked={referenceLargeFiles}
            onCheckedChange={(next) => void toggleFileReferences(next)}
            disabled={loadingChatSettings || referenceState === 'saving'}
            aria-label={t('settings.referenceLargeFiles')}
          />
        </SettingsRow>
        {referenceState === 'failed' && <p role="alert" className="pb-3 text-xs text-destructive">{t('settings.referenceLargeFilesFailed')}</p>}
        <SettingsRow label={t('settings.historyEvidence')} description={t('settings.historyEvidenceDesc')}>
          <Checkbox mark="square" checked={historyEvidence} onCheckedChange={next => void saveHistory(next)}
            disabled={loadingChatSettings || historyState === 'saving'} aria-label={t('settings.historyEvidence')} />
        </SettingsRow>
        {historyEvidence && (
          <SettingsRow label={t('settings.historyMode')} description={t(`settings.historyMode.${historyMode}Desc`)}>
            <Select className="min-w-40" value={historyMode} onValueChange={saveHistory}
              disabled={loadingChatSettings || historyState === 'saving'}>
              <SelectTrigger aria-label={t('settings.historyMode')}>{t(`settings.historyMode.${historyMode}`)}</SelectTrigger>
              <SelectContent portal>
                {HISTORY_MODES.map(mode => (
                  <SelectItem key={mode} value={mode}>{t(`settings.historyMode.${mode}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsRow>
        )}
        {historyState === 'failed' && <p role="alert" className="pb-3 text-xs text-destructive">{t('settings.historyEvidenceFailed')}</p>}
        <SettingsRow label={t('settings.behavior')} description={t('settings.behaviorDesc')}>
          <RadioGroup
            orientation="horizontal"
            value={behavior}
            onValueChange={(next) => setBehavior(next as StreamingBehavior)}
            className="gap-4"
          >
            <RadioGroupItem value="steer" label={t('settings.behaviorSteer')} />
            <RadioGroupItem value="followUp" label={t('settings.behaviorFollowUp')} />
          </RadioGroup>
        </SettingsRow>
        <SettingsRow
          label={t('settings.allowMidRunChanges')}
          description={t('settings.allowMidRunChangesDesc')}
        >
          <Checkbox
            mark="square"
            checked={allowMidRunChanges}
            disabled={savingMidRunChanges}
            aria-label={t('settings.allowMidRunChanges')}
            onCheckedChange={(value) => {
              setSavingMidRunChanges(true)
              setMidRunChangesError(false)
              void window.pi.setAllowMidRunChanges(value === true)
                .then(allowMidRunChanges => applyGeneralSettings({ allowMidRunChanges }))
                .catch(() => setMidRunChangesError(true))
                .finally(() => setSavingMidRunChanges(false))
            }}
          />
        </SettingsRow>
        {midRunChangesError ? <p role="alert" className="pb-3 text-xs text-destructive">{t('settings.allowMidRunChangesFailed')}</p> : null}
      </SettingsGroup>


      {/* Three knobs of the same kind — how long something may go unanswered
          before the app moves on — share one group instead of one card each. */}
      <SettingsGroup title={t('settings.timeoutGroup')}>
        <SettingsRow label={t('bashTask.maxWait')} description={t('bashTask.maxWaitDesc')}>
          <Input
            value={waitSeconds}
            onChange={(value) => setWaitSeconds(sanitizeSeconds(value))}
            onBlur={() => setWaitSeconds(clampWaitSeconds(waitSeconds))}
            onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
            inputMode="decimal"
            disabled={savingWait}
            aria-label={t('bashTask.waitSeconds')}
            className="w-20"
            classNames={{ input: 'text-center' }}
          />
          <span className="text-xs text-muted-foreground">{t('bashTask.secondsUnit')}</span>
          <Button variant="ghost" size="sm" disabled={!validWait || waitMs === savedWait || savingWait} onClick={() => void saveWait()}>{t('bashTask.save')}</Button>
        </SettingsRow>
        {waitError ? <p className="pb-3 text-xs text-destructive" role="status">{t('bashTask.saveFailed')}</p> : null}
        <SettingsRow label={t('askUser.timeoutLabel')} description={t('askUser.timeoutDesc')}>
          <Input
            value={askTimeout}
            onChange={(value) => setAskTimeout(value.replace(/[^0-9]/g, '').slice(0, 4))}
            onBlur={() => setAskTimeout(clampAskTimeout(askTimeout))}
            onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
            inputMode="numeric"
            disabled={savingAskTimeout}
            aria-label={t('askUser.timeoutSeconds')}
            className="w-20"
            classNames={{ input: 'text-center' }}
          />
          <span className="text-xs text-muted-foreground">{t('askUser.secondsUnit')}</span>
          <Button variant="ghost" size="sm" disabled={!validAskTimeout || askTimeoutValue === savedAskTimeout || savingAskTimeout} onClick={() => void saveAskTimeout()}>{t('askUser.save')}</Button>
        </SettingsRow>
        {askTimeoutError ? <p className="pb-3 text-xs text-destructive" role="status">{t('askUser.saveFailed')}</p> : null}
        <SettingsRow
          label={t('settings.responseTimeoutLabel')}
          description={t('settings.responseTimeoutDesc')}
        >
          <Input
            value={responseTimeout}
            onChange={(value) => setResponseTimeout(value.replace(/[^0-9]/g, '').slice(0, 4))}
            onBlur={() => setResponseTimeout(clampResponseTimeout(responseTimeout))}
            onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
            inputMode="numeric"
            disabled={savingResponseTimeout}
            aria-label={t('settings.responseTimeoutSeconds')}
            className="w-20"
            classNames={{ input: 'text-center' }}
          />
          <span className="text-xs text-muted-foreground">{t('settings.timeoutSecondsUnit')}</span>
          <Button variant="ghost" size="sm" disabled={!validResponseTimeout || responseTimeoutValue === savedResponseTimeout || savingResponseTimeout} onClick={() => void saveResponseTimeout()}>{t('settings.timeoutSave')}</Button>
        </SettingsRow>
        {responseTimeoutError ? <p className="pb-3 text-xs text-destructive" role="status">{t('settings.timeoutSaveFailed')}</p> : null}
      </SettingsGroup>

      <SettingsGroup title={t('settings.securityGroup')}>
        <SettingsRow label={t('sandbox.modeLabel')} description={t('sandbox.modeDesc')}>
          <RadioGroup
            orientation="horizontal"
            value={sandboxMode}
            onValueChange={(next) => applySandboxMode(next as SandboxMode)}
            className="gap-4"
          >
            <RadioGroupItem value="read-only" disabled={savingSandbox} label={t('sandbox.readOnly')} />
            <RadioGroupItem value="workspace-write" disabled={savingSandbox} label={t('sandbox.workspaceWrite')} />
            <RadioGroupItem value="danger-full-access" disabled={savingSandbox} label={t('sandbox.fullAccess')} />
          </RadioGroup>
        </SettingsRow>
        {/* A host that runs unconfined needs no status line: the radio group
            above already shows which mode is on. Only an unfreeable or missing
            runner says something the user has to act on. */}
        {sandbox && sandbox.support !== 'host' ? (
          <div data-sandbox-status className={sandbox.support === 'dependencies-missing' ? 'pb-3 text-xs text-destructive' : 'pb-3 text-xs text-muted-foreground'} role="status">
            {t(`sandbox.status.${sandbox.support}`, { backend: sandbox.backend ?? '' })}
          </div>
        ) : null}
        {sandboxError ? <p className="pb-3 text-xs text-destructive" role="alert">{t('sandbox.saveFailed')}</p> : null}
        <SettingsRow label={t('debug.settingsEnable')} description={t('debug.settingsEnableDesc')}>
          <Checkbox
            mark="square"
            checked={debugEnabled}
            disabled={savingDebug}
            aria-label={t('debug.settingsEnable')}
            onCheckedChange={(value) => {
              setSavingDebug(true)
              setDebugError(false)
              void window.pi.setDebugEnabled(value === true)
                .then(() => applyGeneralSettings({ debugEnabled: value === true }))
                .catch(() => setDebugError(true))
                .finally(() => setSavingDebug(false))
            }}
          />
        </SettingsRow>
        {debugError ? <p role="alert" className="pb-3 text-xs text-destructive">{t('debug.settingsSaveFailed')}</p> : null}
      </SettingsGroup>

      <SettingsGroup title={t('settings.storage')}>
        <SettingsRow label={t('settings.officePreview')} description={t('settings.officePreviewDesc')}>
          <Checkbox
            mark="square"
            checked={officePreviewEnabled === true}
            disabled={officePreviewEnabled === undefined || savingOfficePreview}
            aria-label={t('settings.officePreview')}
            onCheckedChange={value => {
              setSavingOfficePreview(true)
              setOfficePreviewError(false)
              void setOfficePreviewEnabled(value === true)
                .then(() => applyGeneralSettings({ officePreviewEnabled: value === true }))
                .catch(() => setOfficePreviewError(true))
                .finally(() => setSavingOfficePreview(false))
            }}
          />
        </SettingsRow>
        {officePreviewError ? <p role="alert" className="pb-3 text-xs text-destructive">{t('settings.officePreviewFailed')}</p> : null}
        <SettingsRow label={t('rewind.setting')} description={t('rewind.settingDescription')}>
          <Checkbox mark="square" checked={checkpoints} disabled={savingCheckpoints} aria-label={t('rewind.setting')} onCheckedChange={value => {
            setSavingCheckpoints(true); setCheckpointError(false)
            void window.pi.setCheckpointsEnabled(value === true)
              .then(checkpointsEnabled => applyGeneralSettings({ checkpointsEnabled }), () => setCheckpointError(true))
              .finally(() => setSavingCheckpoints(false))
          }} />
        </SettingsRow>
        {checkpointError ? <p role="alert" className="pb-3 text-xs text-destructive">{t('rewind.settingFailed')}</p> : null}
        <SettingsRow label={t('settings.credentials')} description={<>
          {t('settings.credentialsDesc')}
          {agentStoragePaths && <span data-storage-path className="block [overflow-wrap:anywhere]">{agentStoragePaths.credentialsFile}</span>}
        </>}>
          <Button variant="outline" size="sm" className="whitespace-nowrap" disabled={!agentStoragePaths}
            onClick={() => void openStoragePath(agentStoragePaths?.credentialsFile)}>
            <FileText aria-hidden className="size-4 shrink-0" />
            {t('settings.openCredentialsFile')}
          </Button>
        </SettingsRow>
        <SettingsRow label={t('settings.sessions')} description={<>
          {t('settings.sessionsDesc')}
          {agentStoragePaths && <span data-storage-path className="block [overflow-wrap:anywhere]">{agentStoragePaths.sessionsDirectory}</span>}
        </>}>
          <Button variant="outline" size="sm" className="whitespace-nowrap" disabled={!agentStoragePaths}
            onClick={() => void openStoragePath(agentStoragePaths?.sessionsDirectory)}>
            <FolderOpen aria-hidden className="size-4 shrink-0" />
            {t('settings.openSessionsFolder')}
          </Button>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={t('settings.about')}>
        <SettingsRow
          label={t('app.name')}
          description={t('settings.appDescription')}
        >
          <span className="text-xs text-muted-foreground">
            {version ? t('settings.version', { version }) : t('settings.versionUnknown')}
          </span>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('settings.openProjectPage')}
            onClick={() => void openWebLink('https://github.com/111-test-111/pith')}
          >
            {t('settings.openProjectPage')}
          </Button>
        </SettingsRow>
      </SettingsGroup>
    </div>
  )
}
