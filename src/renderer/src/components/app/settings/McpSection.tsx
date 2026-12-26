import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  CircleAlert,
  ChevronRight,
  ExternalLink,
  Info,
  KeyRound,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Wrench,
  X
} from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { CenterMorphModal, CenterMorphModalContent } from '@/components/motion/center-morph-modal'
import { Checkbox } from '@/components/motion/checkbox'
import { Input } from '@/components/motion/input'
import { RadioGroup, RadioGroupItem } from '@/components/motion/radio'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/motion/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { useOpenWebLink } from '@/lib/browser/open-link'
import type { MessageKey } from '@/i18n/locales/en'
import { cn } from '@/lib/utils'
import { FadeScroll } from '@/components/app/FadeScroll'
import { AgentDisclosure } from '@/components/agents/agent-disclosure'
import {
  MCP_DOCS_URL,
  MCP_EXPOSURES,
  MCP_PROTOCOLS,
  isMcpOverride,
  mcpServerKey,
  createEmptyMcpServerForm,
  formToServerEntry,
  parseMcpConfigJson,
  parseMcpServerSnippet,
  serverEntryToForm,
  unsupportedMcpField,
  validateMcpServerEntry,
  validateMcpServerForm,
  validateMcpConfigDocument,
  type McpKeyValue,
  type McpServerEntry,
  type McpServerForm,
  type McpTransportKind
} from '@/lib/mcp-config'
import {
  clearMcpActionError,
  deleteMcpServer,
  fetchMcpServerDetail,
  peekMcpServerDetail,
  refreshMcpState,
  setMcpServerDisabled,
  upsertMcpServer,
  useMcpStore,
  writeMcpConfig
} from '@/lib/mcp-store'
import { findMcpPreset, type CatalogPreset, type McpPresetId } from '@/lib/mcp-presets'
import { getToolParameterFields } from '@/lib/tool-schema'
import { FORM_CHOICE_TEXT, FORM_FIELD_HEADING, FORM_INPUT_LABEL, FORM_PANEL_TITLE } from '@/lib/form-standard'
import type {
  McpConfigFileDTO,
  McpConfigIssueDTO,
  McpExposure,
  McpRuntimeStatus,
  McpServerDTO,
  McpServerDetailDTO,
  McpSignInRequest,
  McpSignInResult
} from '../../../../../shared/types'
import { ConfirmDialog } from '../ConfirmDialog'
import { LabelTooltip } from '../LabelTooltip'
import { McpCatalog, McpPresetDialog, McpServerIcon, useMcpPresetSearch } from './McpCatalog'
import { SettingsList } from './SettingsRow'
import { SettingsHeader } from './SettingsHeader'

/**
 * Settings → MCP: Pi's built-in configuration, at the native global and
 * trusted-project paths. Tool metadata comes from the active SDK session.
 */

const JSON_SAVE_DEBOUNCE_MS = 800

interface JsonDraft {
  text: string
  savedText: string
  parseError: string | null
}

interface EditorState {
  form: McpServerForm
  /** The original file for an existing server. */
  targetPath?: string
  /** Trusted project file at the time the Add form was opened. */
  projectPath?: string
  scope: 'global' | 'project'
  /** Adding offers a paste-a-snippet mode beside the visual form. */
  mode: 'visual' | 'json'
  snippet: string
}

type LoginTarget = {
  request: McpSignInRequest
  result: Exclude<McpSignInResult, 'added' | 'connected' | 'cancelled'> | null
}

const STATUS_META: Record<McpRuntimeStatus, { dot: string; labelKey: MessageKey }> = {
  configured: { dot: 'border border-muted-foreground/50', labelKey: 'mcp.status.configured' },
  connecting: { dot: 'bg-status-info', labelKey: 'mcp.status.connecting' },
  connected: { dot: 'bg-status-success', labelKey: 'mcp.status.connected' },
  disconnected: { dot: 'border border-muted-foreground/50', labelKey: 'mcp.status.disconnected' },
  failed: { dot: 'bg-status-error', labelKey: 'mcp.status.failed' },
  'needs-auth': { dot: 'bg-status-warn', labelKey: 'mcp.status.needsAuth' },
  disabled: { dot: 'bg-status-idle', labelKey: 'mcp.status.disabled' }
}

function shortenPath(path: string): string {
  return path.replace(/^\/(?:Users|home)\/[^/]+/, '~')
}

function serverDisplayName(name: string): string {
  return name === 'workiq' ? findMcpPreset(name)?.name ?? name : name
}

export function McpSection({ active, onOpenProviders }: { active: boolean; onOpenProviders: () => void }) {
  const { t } = useI18n()
  const openWebLink = useOpenWebLink()
  const { status, data, error, busy, actionError } = useMcpStore()
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [toolsTarget, setToolsTarget] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<McpServerDTO | null>(null)
  const [search, setSearch] = useState('')
  const [jsonOpen, setJsonOpen] = useState(false)
  const [presetTarget, setPresetTarget] = useState<CatalogPreset | null>(null)
  const [loginTarget, setLoginTarget] = useState<LoginTarget | null>(null)
  const dialogTrigger = useRef<HTMLButtonElement>(null)
  const installButton = useRef<HTMLButtonElement>(null)
  const toolsOpenRequest = useRef(0)
  const pendingLogin = useRef<McpSignInRequest | null>(null)
  const matchesPreset = useMcpPresetSearch()

  const cancelPendingLogin = useCallback(() => {
    const request = pendingLogin.current
    pendingLogin.current = null
    if (request) void window.pi.mcpCancelSignIn(request.requestId).catch(() => {})
  }, [])
  useLayoutEffect(() => {
    if (!active) return
    return () => {
      // Invalidate a preset save still awaiting IPC as well as a started login.
      dialogTrigger.current = null
      cancelPendingLogin()
    }
  }, [active, cancelPendingLogin])

  useEffect(() => {
    if (active) void refreshMcpState()
    else {
      toolsOpenRequest.current += 1
      setEditor(null)
      setToolsTarget(null)
      setDeleteTarget(null)
      setPresetTarget(null)
      setLoginTarget(null)
    }
  }, [active])

  // Tool details are an in-memory read in main. Warm the cache while the roster
  // is idle so opening the viewer never has to paint a loading placeholder.
  const prefetchTools = useCallback((serverName: string) => {
    if (peekMcpServerDetail(serverName)) return
    void fetchMcpServerDetail(serverName).catch(() => {})
  }, [])
  useEffect(() => {
    if (!active || !data) return
    for (const server of data.servers) prefetchTools(server.name)
  }, [active, data, prefetchTools])

  const openTools = useCallback((serverName: string, trigger: HTMLButtonElement) => {
    dialogTrigger.current = trigger
    const request = ++toolsOpenRequest.current
    if (peekMcpServerDetail(serverName)) {
      setToolsTarget(serverName)
      return
    }
    // Cold cache (e.g. right after a refresh): read first so the modal's very
    // first painted frame already contains the tools, with or without motion.
    void fetchMcpServerDetail(serverName)
      .catch(() => null)
      .then(() => {
        if (request === toolsOpenRequest.current) setToolsTarget(serverName)
      })
  }, [])

  useEffect(() => {
    if (actionError) clearMcpActionError()
  }, [editor, toolsTarget, deleteTarget, presetTarget]) // eslint-disable-line react-hooks/exhaustive-deps -- a fresh dialog starts clean

  const restoreFocus = useCallback(() => {
    const trigger = dialogTrigger.current
    dialogTrigger.current = null
    requestAnimationFrame(() => {
      const target = trigger?.isConnected && !trigger.disabled ? trigger : installButton.current
      target?.focus({ preventScroll: true })
    })
  }, [])
  const closeEditor = useCallback(() => { setEditor(null); restoreFocus() }, [restoreFocus])
  const closeTools = useCallback(() => { setToolsTarget(null); restoreFocus() }, [restoreFocus])
  const closeLogin = useCallback(() => {
    cancelPendingLogin()
    setLoginTarget(null)
    setPresetTarget(null)
    restoreFocus()
  }, [cancelPendingLogin, restoreFocus])

  useEffect(() => {
    if (loginTarget && loginTarget.request.sessionPath !== data?.sessionPath) closeLogin()
  }, [loginTarget, data?.sessionPath, closeLogin])

  const intro = (
    <SettingsHeader
      title={t('settings.mcp')}
      description={t('settings.mcpDesc')}
      actions={
        <Input
          type="search"
          classNames={{ input: 'text-sm' }}
          aria-label={t('mcp.search')}
          placeholder={t('mcp.search')}
          value={search}
          onChange={setSearch}
          leftIcon={<Search />}
          spellCheck={false}
          autoComplete="off"
          disabled={!data}
          className="w-56 max-w-full"
        />
      }
    />
  )

  if (!data) return (
    <div className="space-y-6">
      {intro}
      {status === 'error' ? (
        <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{t('mcp.loadFailed')}</p>
          {error ? <p className="break-words text-xs">{error}</p> : null}
          <Button variant="outline" size="sm" onClick={() => void refreshMcpState()}>{t('settings.toolsRetry')}</Button>
        </div>
      ) : <p role="status" className="text-sm text-muted-foreground">{t('mcp.loading')}</p>}
    </div>
  )

  const existingNames = data.servers.map((server) => server.name)
  const { sessionPath } = data
  const presetLogin = loginTarget?.request.preset ? loginTarget : null
  const query = search.trim().toLowerCase()
  const configured = new Set<McpPresetId>()
  const roster = data.servers.flatMap((server) => {
    const preset = findMcpPreset(server.name)
    if (preset) configured.add(preset.id)
    const match = !query || server.name.toLowerCase().includes(query) || server.summary.toLowerCase().includes(query) || (preset && matchesPreset(preset, query))
    return match ? [{ server, preset }] : []
  })

  const startLogin = async (target: Omit<McpSignInRequest, 'requestId'>) => {
    if (pendingLogin.current) return
    const request: McpSignInRequest = { ...target, requestId: crypto.randomUUID() }
    pendingLogin.current = request
    setLoginTarget({ request, result: null })

    const result = await window.pi.mcpSignIn(request).catch(() => 'failed' as const)
    if (pendingLogin.current !== request) return
    pendingLogin.current = null
    void refreshMcpState()
    if (result === 'added' || result === 'connected' || result === 'cancelled') closeLogin()
    else setLoginTarget({ request, result })
  }

  const savePreset = async (preset: CatalogPreset, entry: McpServerEntry) => {
    if (busy) return
    const { id, connection } = preset
    if (configured.has(id)) {
      closeLogin()
      return
    }
    const sourcePath = data.global.path
    if (connection.kind === 'oauth') {
      if (sessionPath) void startLogin({ name: id, sessionPath, preset: { sourcePath, entry } })
      return
    }
    const trigger = dialogTrigger.current
    const ok = await upsertMcpServer({ scope: 'global', targetPath: sourcePath, originalName: null, name: id, entry })
    if (!ok || !trigger || dialogTrigger.current !== trigger) return
    closeLogin()
  }

  const startPreset = (preset: CatalogPreset, trigger: HTMLButtonElement) => {
    dialogTrigger.current = trigger
    setPresetTarget(preset)
  }

  const startNew = (trigger: HTMLButtonElement) => {
    dialogTrigger.current = trigger
    setEditorError(null)
    setEditor({
      form: createEmptyMcpServerForm(),
      projectPath: data.projectTrusted ? data.project?.path : undefined,
      scope: 'global',
      mode: 'visual',
      snippet: ''
    })
  }

  const startEdit = (server: McpServerDTO, trigger: HTMLButtonElement) => {
    if (!server.editable || !server.sourcePath) return
    dialogTrigger.current = trigger
    setEditorError(null)
    setEditor({
      form: serverEntryToForm(server.name, server.entry),
      targetPath: server.sourcePath,
      scope: server.scope === 'project' ? 'project' : 'global',
      mode: isMcpOverride(server.entry) ? 'json' : 'visual',
      snippet: JSON.stringify({ [server.name]: server.entry }, null, 2)
    })
  }

  const saveEditor = async () => {
    if (!editor || busy) return
    const targetPath = editor.targetPath ?? (editor.scope === 'project' ? editor.projectPath : undefined)
    if (editor.scope === 'project' && (!data.projectTrusted || !targetPath || data.project?.path !== targetPath)) {
      setEditorError(t('mcp.error.projectChanged'))
      return
    }
    if (editor.mode === 'json') {
      const parsed = parseMcpServerSnippet(editor.snippet)
      if (!parsed.ok) {
        setEditorError(
          parsed.issue === 'json'
            ? `${t('mcp.error.snippetJson')} ${parsed.detail ?? ''}`.trim()
            : parsed.issue === 'multiple'
              ? t('mcp.error.snippetMultiple', { count: parsed.count ?? 0 })
              : t('mcp.error.snippetShape')
        )
        return
      }
      const override = editor.scope === 'project' && isMcpOverride(parsed.entry)
      const duplicate = data.servers.some(server => server.name !== editor.form.originalName &&
        mcpServerKey(server.name) === mcpServerKey(parsed.name) &&
        !(override && server.scope === 'global' && server.name === parsed.name))
      if (duplicate) {
        setEditorError(t('mcp.error.duplicate', { name: parsed.name }))
        return
      }
      if (!override) {
        const form = { ...serverEntryToForm(parsed.name, parsed.entry), originalName: editor.form.originalName }
        const [issue] = validateMcpServerForm(form, [], editor.scope)
        if (issue && issue !== 'legacyField') {
          setEditorError(t(`mcp.error.${issue}` as MessageKey, { name: parsed.name }))
          return
        }
      }
      const invalidNativeField = validateMcpServerEntry(parsed.name, parsed.entry, editor.scope)
      if (invalidNativeField) {
        setEditorError(t(unsupportedMcpField(parsed.entry) ? 'mcp.error.legacyField' : 'mcp.error.configField', { field: invalidNativeField }))
        return
      }
      const ok = await upsertMcpServer({
        scope: editor.scope,
        targetPath,
        originalName: editor.form.originalName ?? null,
        name: parsed.name,
        entry: parsed.entry
      })
      if (ok) closeEditor()
      return
    }
    const issues = validateMcpServerForm(editor.form, existingNames, editor.scope)
    if (issues.length > 0) {
      setEditorError(t(`mcp.error.${issues[0]}` as MessageKey, { name: editor.form.name.trim() }))
      return
    }
    const ok = await upsertMcpServer({
      targetPath,
      scope: editor.targetPath ? undefined : editor.scope,
      originalName: editor.form.originalName ?? null,
      name: editor.form.name.trim(),
      entry: formToServerEntry(editor.form)
    })
    if (ok) closeEditor()
  }

  return (
    <div className="@container space-y-6">
      {intro}

      {actionError && !editor && !presetTarget ? (
        <div role="alert" className="flex items-start gap-2 rounded-item border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 break-words">{actionError}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('settings.extensionDismissError')}
            onClick={clearMcpActionError}
            className="size-5 shrink-0"
          >
            <X className="size-3" />
          </Button>
        </div>
      ) : null}

      <section aria-labelledby="mcp-servers-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <h3 id="mcp-servers-title" className="text-base font-medium text-foreground">{t('mcp.configuredTitle')}</h3>
            <LabelTooltip content={data.global.path} wrap wrapperClassName="mt-1 block max-w-full min-w-0">
              <p className="truncate font-mono text-xs leading-ui-tight text-muted-foreground">{shortenPath(data.global.path)}</p>
            </LabelTooltip>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Tooltip content={t('mcp.refresh')}>
              <Button variant="ghost" size="icon" aria-label={t('mcp.refresh')} disabled={status === 'loading'} onClick={() => void refreshMcpState()}>
                <RefreshCw className="size-4" />
              </Button>
            </Tooltip>
            <Button variant="ghost" size="sm" onClick={() => void openWebLink(MCP_DOCS_URL)}>
              {t('mcp.docs')}<ExternalLink className="size-3.5" />
            </Button>
            <Button ref={installButton} variant="primary" size="sm" disabled={Boolean(busy)} onClick={(event) => startNew(event.currentTarget)}>
              <Plus className="size-4" />{t('mcp.add')}
            </Button>
          </div>
        </div>

        {status === 'error' ? <p role="alert" className="mb-3 break-words text-xs text-destructive">{t('mcp.loadFailed')} {error}</p> : null}
        {data.configIssues.length > 0 ? <ConfigIssues issues={data.configIssues} /> : null}

        <SettingsList leadingDivider data-mcp-roster>
          {roster.length === 0 ? (
            <div className="flex min-h-28 flex-col items-center justify-center gap-2 px-4 py-4 text-center">
              <Plug className="size-5 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">{t(query ? 'mcp.noMatchingServers' : 'mcp.empty')}</p>
            </div>
          ) : roster.map(({ server, preset }) => (
            <ServerRow
              key={server.name}
              server={server}
              preset={preset}
              busy={Boolean(busy)}
              onToggle={(enabled) => void setMcpServerDisabled(server.name, !enabled)}
              onShowTools={(trigger) => openTools(server.name, trigger)}
              onPrefetchTools={() => prefetchTools(server.name)}
              onEdit={(trigger) => startEdit(server, trigger)}
              onDelete={() => setDeleteTarget(server)}
              onSignIn={sessionPath ? (trigger) => {
                dialogTrigger.current = trigger
                void startLogin({ name: server.name, sessionPath })
              } : undefined}
              onOpenProviders={onOpenProviders}
            />
          ))}
        </SettingsList>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={jsonOpen}
          aria-controls="mcp-json-config"
          className="mt-2 px-1.5 hover:bg-transparent"
          onClick={() => setJsonOpen((open) => !open)}
        >
          <ChevronRight className={cn('size-3.5', jsonOpen && 'rotate-90')} />
          {t('mcp.jsonConfig')}
        </Button>
        <div id="mcp-json-config" hidden={!jsonOpen} className="mt-2">
          <GlobalJsonConfig key={data.global.path} file={data.global} />
        </div>
      </section>

      <McpCatalog query={query} configured={configured} disabled={Boolean(busy || data.global.parseError)} onSelect={startPreset} />
      {active && presetTarget ? (
        <McpPresetDialog key={presetTarget.id} preset={presetTarget} canSignIn={sessionPath !== null} signingIn={presetLogin?.result === null}
          busy={Boolean(busy)} error={presetLogin?.result ? t(`mcp.login.${presetLogin.result === 'unavailable' ? 'failed' : presetLogin.result}`) : actionError}
          onClose={closeLogin} onSave={(entry) => void savePreset(presetTarget, entry)} />
      ) : null}
      {active && loginTarget && !presetLogin ? (
        <McpLoginDialog target={loginTarget} onClose={closeLogin} />
      ) : null}

      <ServerEditorDialog
        editor={active ? editor : null}
        error={editorError ?? actionError}
        saving={busy !== null && busy.startsWith('upsert:')}
        projectAvailable={Boolean(editor?.projectPath)}
        onChange={(form) => {
          setEditorError(null)
          setEditor((prev) => (prev ? { ...prev, form } : prev))
        }}
        onModeChange={(mode) => {
          setEditorError(null)
          setEditor((prev) => (prev ? { ...prev, mode } : prev))
        }}
        onScopeChange={(scope) => {
          setEditor((prev) => (prev ? { ...prev, scope } : prev))
        }}
        onSnippetChange={(snippet) => {
          setEditorError(null)
          setEditor((prev) => (prev ? { ...prev, snippet } : prev))
        }}
        onClose={closeEditor}
        onSave={() => void saveEditor()}
      />
      <ServerToolsDialog
        name={active ? toolsTarget : null}
        sessionPath={data.sessionPath}
        server={data.servers.find((server) => server.name === toolsTarget) ?? null}
        onClose={closeTools}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('mcp.deleteTitle')}
        message={t('mcp.deleteMessage', { name: deleteTarget ? serverDisplayName(deleteTarget.name) : '' })}
        confirmLabel={t('common.delete')}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget?.sourcePath) void deleteMcpServer(deleteTarget.sourcePath, deleteTarget.name)
        }}
      />
    </div>
  )
}

// ---- native config diagnostics ----

function ConfigIssues({ issues }: { issues: McpConfigIssueDTO[] }) {
  const { t } = useI18n()
  return (
    <div className="mb-3 space-y-2 rounded-item border border-status-warn/30 bg-status-warn/5 px-3 py-2.5">
      <p className="flex items-center gap-2 text-xs font-medium text-warn-text">
        <Info className="size-3.5 shrink-0" />{t('mcp.configIssuesTitle')}
      </p>
      <ul className="list-disc space-y-1 pl-5 text-xs text-warn-text">
        {issues.map((issue, index) => (
          <li key={index}>
            {t(issue.scope === 'global' ? 'mcp.scope.global' : 'mcp.scope.project')}: {' '}
            {t(issue.code === 'legacyField' && !issue.name
              ? 'mcp.issue.legacyRootField'
              : issue.code === 'invalidField' && !issue.name
                ? 'mcp.issue.invalidRootField'
                : `mcp.issue.${issue.code}` as MessageKey, {
              name: issue.name ?? '',
              field: issue.field ?? '',
              detail: issue.detail ?? ''
            })}
          </li>
        ))}
      </ul>
      <p className="text-xs text-warn-text">{t('mcp.configIssuesHint')}</p>
    </div>
  )
}

// ---- server roster row ----

function ServerRow({
  server,
  preset,
  busy,
  onToggle,
  onShowTools,
  onPrefetchTools,
  onEdit,
  onDelete,
  onSignIn,
  onOpenProviders
}: {
  server: McpServerDTO
  preset?: CatalogPreset
  busy: boolean
  onToggle: (enabled: boolean) => void
  onShowTools: (trigger: HTMLButtonElement) => void
  onPrefetchTools: () => void
  onEdit: (trigger: HTMLButtonElement) => void
  onDelete: () => void
  onSignIn?: (trigger: HTMLButtonElement) => void
  onOpenProviders: () => void
}) {
  const { t } = useI18n()
  const displayName = serverDisplayName(server.name)
  const statusMeta = server.status ? STATUS_META[server.status] : null
  const needsAuth = server.editable && !server.disabled && server.status === 'needs-auth'
  const provider = needsAuth && server.auth?.kind === 'provider' ? server.auth.providerId : undefined
  const transportLabel =
    server.transport === 'http'
      ? t('mcp.type.http')
      : server.transport === 'registered'
        ? t('mcp.type.registered')
        : t('mcp.type.stdio')
  const scopeLabel =
    server.scope === 'global'
      ? t('mcp.scope.global')
      : server.scope === 'project'
        ? t('mcp.scope.project')
        : null

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 py-3.5 @min-[28rem]:grid-cols-[auto_minmax(0,1fr)_auto]" data-mcp-server={server.name}>
      <McpServerIcon preset={preset} transport={server.transport} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <h4 className="min-w-0 truncate text-sm text-foreground">{displayName}</h4>
          {statusMeta ? (
            <span className="inline-flex min-w-0 items-center gap-1.5 text-micro text-muted-foreground">
              <span aria-label={t(statusMeta.labelKey)} data-mcp-status className={cn('size-1.5 shrink-0 rounded-full', statusMeta.dot)} />
              <span className="truncate">{t(server.status === 'configured' ? 'mcp.configuredShort' : statusMeta.labelKey)}</span>
            </span>
          ) : null}
        </div>
        {server.transport !== 'registered' && server.summary !== '—' ? <p className="mt-0.5 truncate font-mono text-xs leading-ui-tight text-muted-foreground">{server.summary}</p> : null}
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-micro leading-ui-tight text-muted-foreground">
          {[transportLabel, scopeLabel, t(`mcp.exposure.${server.exposure}`), server.toolCount === null ? null : t(server.toolCount === 1 ? 'mcp.toolCountOne' : 'mcp.toolCount', { count: server.toolCount })].filter(Boolean).map((label, index) => (
            <span key={index} className="inline-flex items-center gap-1.5">
              {index > 0 ? <span aria-hidden="true">·</span> : null}{label}
            </span>
          ))}
        </div>
        {provider ? <p className="mt-1 break-words text-xs text-muted-foreground">{t('mcp.login.providerHint', { provider })}</p> : null}
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-0.5 @min-[28rem]:col-start-3">
        {needsAuth && server.auth?.kind === 'oauth' && onSignIn ? (
          <Button variant="ghost" size="sm" className="px-2" disabled={busy} onClick={(event) => onSignIn(event.currentTarget)}>
            <KeyRound className="size-4" />{t('mcp.login.action')}
          </Button>
        ) : null}
        {provider ? (
          <Button variant="ghost" size="sm" className="px-2" onClick={onOpenProviders}>
            <KeyRound className="size-4" />{t('mcp.login.openProviders')}
          </Button>
        ) : null}
        <Tooltip content={t('mcp.showTools')}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('mcp.showTools')}
            onPointerEnter={onPrefetchTools}
            onFocus={onPrefetchTools}
            onClick={(event) => onShowTools(event.currentTarget)}
          >
            <Wrench className="size-4" />
          </Button>
        </Tooltip>
        {server.editable ? (
          <>
            <Tooltip content={t('mcp.edit')}>
              <Button variant="ghost" size="icon" aria-label={t('mcp.edit')} disabled={busy} onClick={(event) => onEdit(event.currentTarget)}>
                <Pencil className="size-4" />
              </Button>
            </Tooltip>
            <Tooltip content={t('common.delete')}>
              <Button
                variant="destructive"
                size="icon"
                aria-label={t('common.delete')}
                className="text-muted-foreground hover:text-destructive"
                disabled={busy}
                onClick={onDelete}
              >
                <Trash2 className="size-4" />
              </Button>
            </Tooltip>
          </>
        ) : (
          <Tooltip content={t('mcp.externalHint')}>
            <span className="grid size-8 place-items-center text-muted-foreground/50">
              <Info className="size-3.5" />
            </span>
          </Tooltip>
        )}
        {server.editable ? (
          <Checkbox
            mark="square"
            className="ml-1.5"
            checked={!server.disabled}
            disabled={busy}
            onCheckedChange={onToggle}
            aria-label={t('mcp.toggleServer', { name: displayName })}
          />
        ) : null}
      </div>
    </div>
  )
}

function McpLoginDialog({ target, onClose }: { target: LoginTarget; onClose: () => void }) {
  const { t } = useI18n()
  const title = t('mcp.login.title', { name: serverDisplayName(target.request.name) })
  const result = target.result
  const onOpenChange = useCallback((open: boolean) => { if (!open) onClose() }, [onClose])

  return (
    <CenterMorphModal open onOpenChange={onOpenChange}>
      <CenterMorphModalContent ariaLabel={title} showCloseButton={false} className="max-w-md p-5">
        <h2 className={FORM_PANEL_TITLE}>{title}</h2>
        <p role={result ? 'alert' : 'status'} className={cn('mt-2 text-sm leading-ui', result ? 'text-destructive' : 'text-muted-foreground')}>
          {t(result ? `mcp.login.${result}` : 'mcp.login.waiting')}
        </p>
        <div className="mt-4 flex justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>{t(result ? 'common.close' : 'common.cancel')}</Button>
        </div>
      </CenterMorphModalContent>
    </CenterMorphModal>
  )
}

// ---- global JSON editor ----

function GlobalJsonConfig({ file }: { file: McpConfigFileDTO }) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<JsonDraft>({
    text: file.content,
    savedText: file.content,
    parseError: file.parseError
  })
  const draftRef = useRef(draft)
  draftRef.current = draft
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saving = useRef<{ flushAgain: boolean } | null>(null)
  const fileRef = useRef(file)
  fileRef.current = file
  const conflict = draft.text !== draft.savedText && draft.savedText !== file.content && draft.text !== file.content

  const save = useCallback(async function saveDraft() {
    if (saving.current) {
      saving.current.flushAgain = true
      return
    }
    const current = draftRef.current
    if (current.text === current.savedText || current.savedText !== fileRef.current.content) return
    const parsed = parseMcpConfigJson(current.text)
    if (!parsed.ok || validateMcpConfigDocument(parsed.config, 'global')) return
    const pending = { flushAgain: false }
    saving.current = pending
    const saved = await writeMcpConfig('global', current.text, { path: fileRef.current.path, content: current.savedText })
    saving.current = null
    if (saved) {
      const latest = draftRef.current
      const next = latest.text === current.text
        ? { text: saved.content, savedText: saved.content, parseError: saved.parseError }
        : { ...latest, savedText: saved.content }
      fileRef.current = saved
      draftRef.current = next
      setDraft(next)
      if (pending.flushAgain) void saveDraft()
    }
  }, [])

  // A dirty whole-file draft keeps its original baseline across other writes.
  useEffect(() => {
    setDraft((prev) =>
      prev.text === prev.savedText || prev.text === file.content
        ? { text: file.content, savedText: file.content, parseError: file.parseError }
        : prev
    )
  }, [file.content, file.parseError])

  // Flush a pending debounce on unmount (valid drafts only).
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      void save()
    }
  }, [save])

  const title = t('mcp.globalConfigTitle')

  return (
    <section>
      <div className="px-1 pb-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">{title}</p>
          <LabelTooltip content={file.path} wrap wrapperClassName="min-w-0">
            <Button
              variant="ghost"
              size="sm"
              className="truncate text-caption text-muted-foreground/60 transition-colors hover:text-muted-foreground"
              onClick={() => void window.pi.showInFolder(file.path)}
            >
              {shortenPath(file.path)}
            </Button>
          </LabelTooltip>
        </div>
        <p className="mt-1 text-xs text-muted-foreground/70">{t('mcp.globalConfigHint')}</p>
      </div>
      <Input
        multiline
        rows={10}
          value={draft.text}
          aria-label={title}
          placeholder='{\n  "mcpServers": {}\n}'
          spellCheck={false}
          autoComplete="off"
          classNames={{ input: 'font-mono text-xs leading-ui' }}
          error={draft.parseError ? `${t('mcp.parseError')}: ${draft.parseError}` : undefined}
          onChange={(text) => {
            const parsed = parseMcpConfigJson(text)
            const unsupported = parsed.ok ? validateMcpConfigDocument(parsed.config, 'global') : null
            setDraft((prev) => ({ ...prev, text, parseError: parsed.ok ? (unsupported ? t('mcp.error.configField', { field: unsupported }) : null) : parsed.error }))
            if (timerRef.current) clearTimeout(timerRef.current)
            timerRef.current = setTimeout(() => void save(), JSON_SAVE_DEBOUNCE_MS)
          }}
          onBlur={() => {
            if (timerRef.current) clearTimeout(timerRef.current)
            void save()
          }}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 's') {
              event.preventDefault()
              if (timerRef.current) clearTimeout(timerRef.current)
              void save()
            }
          }}
        />
      {conflict ? (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-destructive">
          <p role="alert">{t('mcp.jsonConflict')}</p>
          <Button variant="outline" size="sm" onClick={() => setDraft({ text: file.content, savedText: file.content, parseError: file.parseError })}>
            {t('mcp.reloadJson')}
          </Button>
        </div>
      ) : null}
    </section>
  )
}

// ---- visual server editor dialog ----


function ServerEditorDialog({
  editor,
  error,
  saving,
  projectAvailable,
  onChange,
  onModeChange,
  onScopeChange,
  onSnippetChange,
  onClose,
  onSave
}: {
  editor: EditorState | null
  error: string | null
  saving: boolean
  projectAvailable: boolean
  onChange: (form: McpServerForm) => void
  onModeChange: (mode: 'visual' | 'json') => void
  onScopeChange: (scope: 'global' | 'project') => void
  onSnippetChange: (snippet: string) => void
  onClose: () => void
  onSave: () => void
}) {
  const { t } = useI18n()
  const form = editor?.form ?? null
  const title = t(form?.originalName ? 'mcp.editTitle' : 'mcp.addTitle')
  const onOpenChange = useCallback((open: boolean) => { if (!open) onClose() }, [onClose])
  const [oauthExpanded, setOauthExpanded] = useState(false)
  const hasOauthSettings = Boolean(form && (
    form.oauthRegistration || form.oauthClientId || form.oauthClientSecret || form.oauthCallbackPort || form.oauthCallbackUrl || form.oauthScope || form.oauthClientName || form.oauthAuthServerMetadataUrl
  ))
  const oauthOpen = oauthExpanded || hasOauthSettings
  const set = (patch: Partial<McpServerForm>) => {
    if (form) onChange({ ...form, ...patch })
  }

  return (
    <CenterMorphModal open={editor !== null} onOpenChange={onOpenChange}>
      <CenterMorphModalContent ariaLabel={title} showCloseButton={false} dismissible={!saving} className="max-w-[52rem]">
      {form && editor ? (
        <div className="flex max-h-[calc(100dvh-6rem)] flex-col p-5">
          <h2 className={FORM_PANEL_TITLE}>{title}</h2>
          <div data-form-items className="mt-3 grid min-h-0 flex-1 gap-5 overflow-y-auto overscroll-contain p-1 md:grid-cols-2">
            {!editor.targetPath ? (
              <div className="grid gap-5 md:col-span-2 md:grid-cols-2">
                <div>
                  <p className={FORM_FIELD_HEADING}>{t('mcp.mode')}</p>
              <RadioGroup
                value={editor.mode}
                onValueChange={(mode) => onModeChange(mode as 'visual' | 'json')}
                orientation="horizontal"
                className="w-full"
              >
                <RadioGroupItem value="visual" label={t('mcp.modeVisual')} className={cn('flex-1', FORM_CHOICE_TEXT)} />
                <RadioGroupItem value="json" label={t('mcp.modeJson')} className={cn('flex-1', FORM_CHOICE_TEXT)} />
              </RadioGroup>
                </div>
                {projectAvailable ? (
                  <div>
                    <p className={FORM_FIELD_HEADING}>{t('mcp.saveScope')}</p>
                    <RadioGroup
                      value={editor.scope}
                      onValueChange={(scope) => onScopeChange(scope as 'global' | 'project')}
                      orientation="horizontal"
                      className="w-full"
                    >
                      <RadioGroupItem value="global" label={t('mcp.scope.global')} className={cn('flex-1', FORM_CHOICE_TEXT)} />
                      <RadioGroupItem value="project" label={t('mcp.scope.project')} className={cn('flex-1', FORM_CHOICE_TEXT)} />
                    </RadioGroup>
                  </div>
                ) : null}
              </div>
            ) : null}

            {editor.mode === 'json' ? (
              <div className="md:col-span-2">
                <Input
                  multiline
                  rows={12}
                  label={t('mcp.snippetLabel')}
                  value={editor.snippet}
                  placeholder={'{\n  "mcpServers": {\n    "my-server": {\n      "url": "https://example.com/mcp"\n    }\n  }\n}'}
                  spellCheck={false}
                  autoComplete="off"
                  // Monospace belongs to the textarea, not the label above it.
                  classNames={{ ...FORM_INPUT_LABEL, input: 'font-mono text-sm leading-ui' }}
                  onChange={onSnippetChange}
                />
                <p className="mt-1.5 text-xs leading-ui-tight text-muted-foreground/70">
                  {t('mcp.snippetHint')}
                </p>
              </div>
            ) : (
              <>
            <Input
              label={t('mcp.name')}
              value={form.name}
              placeholder={t('mcp.namePlaceholder')}
              spellCheck={false}
              autoComplete="off"
              classNames={FORM_INPUT_LABEL}
              onChange={(name) => set({ name })}
            />

            <div>
              <p className={FORM_FIELD_HEADING}>{t('mcp.type')}</p>
              <Tabs
                variant="underline"
                value={form.transport}
                onValueChange={(transport) => set({ transport: transport as McpTransportKind })}
              >
                <TabsList ariaLabel={t('mcp.type')} className="app-single-line flex w-full items-stretch text-xs">
                  <TabsTrigger value="stdio" className="min-h-0 flex-1 justify-center text-xs">{t('mcp.type.stdio')}</TabsTrigger>
                  <TabsTrigger value="http" className="min-h-0 flex-1 justify-center text-xs">{t('mcp.type.http')}</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <Input
              label={t('mcp.description')}
              value={form.description}
              placeholder={t('mcp.descriptionPlaceholder')}
              classNames={FORM_INPUT_LABEL}
              onChange={(description) => set({ description })}
            />

            {form.transport === 'stdio' ? (
              <>
                <Input
                  label={t('mcp.command')}
                  value={form.command}
                  placeholder={t('mcp.commandPlaceholder')}
                  spellCheck={false}
                  autoComplete="off"
                  classNames={FORM_INPUT_LABEL}
                  onChange={(command) => set({ command })}
                />
                <StringListEditor
                  label={t('mcp.args')}
                  rows={form.args}
                  placeholder={t('mcp.argPlaceholder')}
                  addLabel={t('mcp.addArg')}
                  onChange={(args) => set({ args })}
                />
                <KeyValueListEditor
                  label={t('mcp.env')}
                  rows={form.env}
                  keyPlaceholder={t('mcp.envKey')}
                  valuePlaceholder={t('mcp.envValue')}
                  addLabel={t('mcp.addEnv')}
                  onChange={(env) => set({ env })}
                />
                <Input
                  label={t('mcp.cwd')}
                  value={form.cwd}
                  placeholder={t('mcp.cwdPlaceholder')}
                  spellCheck={false}
                  autoComplete="off"
                  classNames={FORM_INPUT_LABEL}
                  onChange={(cwd) => set({ cwd })}
                />
              </>
            ) : (
              <>
                <Input
                  label={t('mcp.url')}
                  value={form.url}
                  placeholder={t('mcp.urlPlaceholder')}
                  spellCheck={false}
                  autoComplete="off"
                  classNames={FORM_INPUT_LABEL}
                  onChange={(url) => set({ url })}
                />
                <KeyValueListEditor
                  label={t('mcp.headers')}
                  rows={form.headers}
                  keyPlaceholder={t('mcp.headerKey')}
                  valuePlaceholder={t('mcp.headerValue')}
                  addLabel={t('mcp.addHeader')}
                  onChange={(headers) => set({ headers })}
                />
                <div>
                  <Input
                    label={t('mcp.authProvider')}
                    value={form.authProvider}
                    placeholder={t('mcp.authProviderPlaceholder')}
                    spellCheck={false}
                    autoComplete="off"
                    classNames={FORM_INPUT_LABEL}
                    onChange={(authProvider) => set({ authProvider })}
                  />
                  <p className="mt-1.5 text-xs leading-ui-tight text-muted-foreground">{t('mcp.authProviderHint')}</p>
                </div>
                <div className="md:col-span-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="justify-start gap-1.5 text-sm"
                    aria-expanded={oauthOpen}
                    aria-controls="mcp-oauth-options"
                    onClick={() => setOauthExpanded((open) => !open)}
                  >
                    {t('mcp.oauthOptions')}
                    <ChevronRight className={cn('size-3.5 transition-transform', oauthOpen && 'rotate-90')} />
                  </Button>
                  <AgentDisclosure id="mcp-oauth-options" open={oauthOpen} className="grid gap-5 pt-2 md:grid-cols-2">
                <div>
                  <p className={FORM_FIELD_HEADING}>{t('mcp.oauthRegistration')}</p>
                  <Select textClassName="text-xs" value={form.oauthRegistration ?? 'auto'} onValueChange={value => set({ oauthRegistration: value as McpServerForm['oauthRegistration'] })}>
                    <SelectTrigger aria-label={t('mcp.oauthRegistration')}><SelectValue /></SelectTrigger>
                    <SelectContent portal>
                      <SelectItem value="auto">{t('mcp.registrationAuto')}</SelectItem>
                      <SelectItem value="dcr">{t('mcp.registrationDcr')}</SelectItem>
                      <SelectItem value="cimd">{t('mcp.registrationCimd')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Input
                  label={t('mcp.oauthClientName')}
                  value={form.oauthClientName}
                  placeholder={t('mcp.oauthClientNamePlaceholder')}
                  autoComplete="off"
                  classNames={FORM_INPUT_LABEL}
                  onChange={(oauthClientName) => set({ oauthClientName })}
                />
                <Input
                  label={t('mcp.oauthMetadataUrl')}
                  value={form.oauthAuthServerMetadataUrl}
                  placeholder={t('mcp.oauthMetadataUrlPlaceholder')}
                  spellCheck={false}
                  autoComplete="off"
                  classNames={FORM_INPUT_LABEL}
                  onChange={(oauthAuthServerMetadataUrl) => set({ oauthAuthServerMetadataUrl })}
                />
                <Input
                  label={t('mcp.oauthClientId')}
                  value={form.oauthClientId}
                  placeholder={t('mcp.oauthClientIdPlaceholder')}
                  spellCheck={false}
                  autoComplete="off"
                  classNames={FORM_INPUT_LABEL}
                  onChange={(oauthClientId) => set({ oauthClientId })}
                />
                <Input
                  label={t('mcp.oauthClientSecret')}
                  type="password"
                  value={form.oauthClientSecret}
                  placeholder={t('mcp.oauthClientSecretPlaceholder')}
                  autoComplete="off"
                  classNames={FORM_INPUT_LABEL}
                  onChange={(oauthClientSecret) => set({ oauthClientSecret })}
                />
                <Input
                  label={t('mcp.oauthCallbackPort')}
                  value={form.oauthCallbackPort}
                  inputMode="numeric"
                  placeholder={t('mcp.oauthCallbackPortPlaceholder')}
                  spellCheck={false}
                  autoComplete="off"
                  classNames={FORM_INPUT_LABEL}
                  onChange={(oauthCallbackPort) => set({ oauthCallbackPort })}
                />
                <Input
                  label={t('mcp.oauthCallbackUrl')}
                  value={form.oauthCallbackUrl}
                  placeholder={t('mcp.oauthCallbackUrlPlaceholder')}
                  spellCheck={false}
                  autoComplete="off"
                  classNames={FORM_INPUT_LABEL}
                  onChange={(oauthCallbackUrl) => set({ oauthCallbackUrl })}
                />
                <Input
                  label={t('mcp.oauthScope')}
                  value={form.oauthScope}
                  placeholder={t('mcp.oauthScopePlaceholder')}
                  spellCheck={false}
                  autoComplete="off"
                  classNames={FORM_INPUT_LABEL}
                  onChange={(oauthScope) => set({ oauthScope })}
                />
                <p className="self-end text-xs leading-ui-tight text-muted-foreground md:col-span-2">{t('mcp.oauthHint')}</p>
                  </AgentDisclosure>
                </div>
              </>
            )}

            <div>
              <p className={FORM_FIELD_HEADING}>{t('mcp.protocol')}</p>
              <Select textClassName="text-xs" value={form.protocol ?? 'auto'} onValueChange={protocol => set({ protocol: protocol as McpServerEntry['protocol'] })}>
                <SelectTrigger aria-label={t('mcp.protocol')}><SelectValue /></SelectTrigger>
                <SelectContent portal>
                  {MCP_PROTOCOLS.map(protocol => (
                    <SelectItem key={protocol} value={protocol}>
                      {protocol === 'auto' ? t('mcp.protocolAuto') : protocol}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1.5 text-xs leading-ui-tight text-muted-foreground">
                {t(form.protocol === '2026-07-28' ? 'mcp.protocolStatelessHint' : 'mcp.protocolAutoHint')}
              </p>
            </div>
            <ExposureField value={form.exposure} onChange={(exposure) => set({ exposure })} />
            <ToolExposureEditor rows={form.toolExposure} onChange={(toolExposure) => set({ toolExposure })} />
            <label className="flex items-center gap-2 text-xs text-foreground">
              <Checkbox
                mark="square"
                checked={!form.enabled}
                onCheckedChange={(disabled) => set({ enabled: !disabled })}
                aria-label={t('mcp.disabledOnSave')}
              />
              {t('mcp.disabledOnSave')}
            </label>
              </>
            )}
          </div>

          {error ? <p className="mt-2 break-words text-xs text-destructive">{error}</p> : null}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" size="sm" disabled={saving} onClick={onSave}>
              {saving ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        </div>
      ) : null}
      </CenterMorphModalContent>
    </CenterMorphModal>
  )
}

function ExposureField({ value, onChange }: { value: McpExposure; onChange: (value: McpExposure) => void }) {
  const { t } = useI18n()
  return (
    <div>
      <p className={FORM_FIELD_HEADING}>{t('mcp.exposure')}</p>
      <Select textClassName="text-xs" value={value} onValueChange={(next) => onChange(next as McpExposure)}>
        <SelectTrigger aria-label={t('mcp.exposure')}><SelectValue /></SelectTrigger>
        <SelectContent portal>
          {MCP_EXPOSURES.map((exposure) => (
            <SelectItem key={exposure} value={exposure}>
              {t(`mcp.exposure.${exposure}` as MessageKey)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="mt-1.5 text-xs leading-ui-tight text-muted-foreground">{t(`mcp.exposureHint.${value}` as MessageKey)}</p>
    </div>
  )
}

function ToolExposureEditor({ rows, onChange }: { rows: McpKeyValue[]; onChange: (rows: McpKeyValue[]) => void }) {
  const { t } = useI18n()
  return (
    <div className="md:col-span-2">
      <p className={FORM_FIELD_HEADING}>{t('mcp.toolExposure')}</p>
      <div className="space-y-1.5">
        {rows.map((row, index) => (
          <div key={index} className="flex items-center gap-1.5">
            <Input
              className="min-w-0 flex-1"
              value={row.key}
              placeholder={t('mcp.toolExposureName')}
              aria-label={t('mcp.toolExposureName')}
              spellCheck={false}
              autoComplete="off"
              onChange={(key) => onChange(rows.map((item, i) => i === index ? { ...item, key } : item))}
            />
            <Select
              fitOptions
              textClassName="text-xs"
              value={MCP_EXPOSURES.includes(row.value as McpExposure) ? row.value : 'codemode'}
              onValueChange={(value) => onChange(rows.map((item, i) => i === index ? { ...item, value } : item))}
            >
              <SelectTrigger aria-label={t('mcp.toolExposure')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent portal>
                {MCP_EXPOSURES.map((exposure) => (
                  <SelectItem key={exposure} value={exposure}>
                    {t(`mcp.exposure.${exposure}` as MessageKey)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="ghost" size="icon" aria-label={t('common.delete')}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}>
              <X className="size-3.5" />
            </Button>
          </div>
        ))}
        <Button variant="ghost" size="sm" onClick={() => onChange([...rows, { key: '', value: 'codemode' }])}>
          <Plus className="size-3.5" />{t('mcp.addToolExposure')}
        </Button>
      </div>
      <p className="mt-1.5 text-xs leading-ui-tight text-muted-foreground">{t('mcp.toolExposureHint')}</p>
    </div>
  )
}

function StringListEditor({
  label,
  rows,
  placeholder,
  addLabel,
  onChange
}: {
  label: string
  rows: string[]
  placeholder: string
  addLabel: string
  onChange: (rows: string[]) => void
}) {
  const { t } = useI18n()
  return (
    <div>
      <p className={FORM_FIELD_HEADING}>{label}</p>
      <div className="space-y-1.5">
        {rows.map((row, index) => (
          <div key={index} className="flex items-center gap-1.5">
            <Input
              className="min-w-0 flex-1"
              value={row}
              placeholder={placeholder}
              aria-label={placeholder}
              spellCheck={false}
              autoComplete="off"
              onChange={(value) => onChange(rows.map((item, i) => (i === index ? value : item)))}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('common.delete')}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              <X className="size-3.5" />
            </Button>
          </div>
        ))}
        <Button variant="ghost" size="sm" onClick={() => onChange([...rows, ''])}>
          <Plus className="size-3.5" />
          {addLabel}
        </Button>
      </div>
    </div>
  )
}

function KeyValueListEditor({
  label,
  rows,
  keyPlaceholder,
  valuePlaceholder,
  addLabel,
  onChange
}: {
  label: string
  rows: McpKeyValue[]
  keyPlaceholder: string
  valuePlaceholder: string
  addLabel: string
  onChange: (rows: McpKeyValue[]) => void
}) {
  const { t } = useI18n()
  return (
    <div>
      <p className={FORM_FIELD_HEADING}>{label}</p>
      <div className="space-y-1.5">
        {rows.map((row, index) => (
          <div key={index} className="flex items-center gap-1.5">
            <Input
              className="min-w-0 flex-1"
              value={row.key}
              placeholder={keyPlaceholder}
              aria-label={keyPlaceholder}
              spellCheck={false}
              autoComplete="off"
              onChange={(key) => onChange(rows.map((item, i) => (i === index ? { ...item, key } : item)))}
            />
            <Input
              className="min-w-0 flex-1"
              value={row.value}
              placeholder={valuePlaceholder}
              aria-label={valuePlaceholder}
              spellCheck={false}
              autoComplete="off"
              onChange={(value) => onChange(rows.map((item, i) => (i === index ? { ...item, value } : item)))}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('common.delete')}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              <X className="size-3.5" />
            </Button>
          </div>
        ))}
        <Button variant="ghost" size="sm" onClick={() => onChange([...rows, { key: '', value: '' }])}>
          <Plus className="size-3.5" />
          {addLabel}
        </Button>
      </div>
    </div>
  )
}

// ---- read-only tools viewer ----

function ServerToolsDialog({
  name,
  sessionPath,
  server,
  onClose
}: {
  name: string | null
  sessionPath: string | null
  server: McpServerDTO | null
  onClose: () => void
}) {
  const { t } = useI18n()
  const targetKey = name ? `${sessionPath ?? ''}\u0000${name}` : null
  // Keep the last target mounted through the exit animation so closing never
  // blanks the panel before the modal itself fades out.
  const lastTarget = useRef<{ key: string; name: string; server: McpServerDTO | null } | null>(null)
  if (name && targetKey) lastTarget.current = { key: targetKey, name, server }
  const shown = name && targetKey ? { key: targetKey, name, server } : lastTarget.current

  const [loaded, setLoaded] = useState<{ key: string; detail: McpServerDetailDTO } | null>(() => {
    const cached = name ? peekMcpServerDetail(name) : null
    return name && targetKey && cached ? { key: targetKey, detail: cached } : null
  })
  const [failedKey, setFailedKey] = useState<string | null>(null)
  const onOpenChange = useCallback((open: boolean) => { if (!open) onClose() }, [onClose])

  useEffect(() => {
    if (!name || !targetKey) return
    let cancelled = false
    // The store cache renders instantly — reopening or switching servers never
    // blanks the panel; the fresh read then replaces the content silently.
    const cached = peekMcpServerDetail(name)
    if (cached) setLoaded({ key: targetKey, detail: cached })
    fetchMcpServerDetail(name)
      .then((result) => {
        if (cancelled) return
        setLoaded({ key: targetKey, detail: result })
        setFailedKey(null)
      })
      .catch(() => {
        // A failure with no cache to fall back on is the only error state.
        if (!cancelled && !cached) setFailedKey(targetKey)
      })
    return () => {
      cancelled = true
    }
  }, [name, targetKey, server?.status, server?.toolCount])

  const shownName = shown?.name ?? null
  const shownServer = shown?.server ?? null
  // Read cache synchronously on render: a warm cache never paints a loading frame.
  const detail = shown
    ? loaded?.key === shown.key ? loaded.detail : peekMcpServerDetail(shown.name)
    : null
  const failed = shown !== null && failedKey === shown.key
  const statusMeta = shownServer?.status ? STATUS_META[shownServer.status] : null
  const title = shownName ? serverDisplayName(shownName) : t('mcp.showTools')

  return (
    <CenterMorphModal open={name !== null} onOpenChange={onOpenChange}>
      <CenterMorphModalContent ariaLabel={title} closeButtonLabel={t('common.close')} className="max-w-xl p-5">
      {shown ? (
        <div className="flex max-h-[74vh] flex-col">
          <div className="flex min-w-0 items-center justify-between gap-3 pr-10">
            <div className="flex min-w-0 max-w-[40%] items-center gap-2">
              {statusMeta ? <span className={cn('size-1.5 shrink-0 rounded-full', statusMeta.dot)} /> : null}
              <h2 className="truncate text-base font-medium text-foreground">{title}</h2>
            </div>
            <div className="flex min-w-0 max-w-[60%] items-center justify-end gap-3">
              {statusMeta ? (
                <Tooltip content={t(statusMeta.labelKey)} wrapperClassName="min-w-0 max-w-[60%] shrink-0">
                  <span className="truncate text-xs text-muted-foreground">{t(statusMeta.labelKey)}</span>
                </Tooltip>
              ) : null}
              {shownServer?.sourcePath ? (
                <LabelTooltip content={shownServer.sourcePath} wrap wrapperClassName="min-w-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-auto min-w-0 max-w-full p-0 text-caption font-normal text-muted-foreground/60 hover:text-muted-foreground"
                    onClick={() => void window.pi.showInFolder(shownServer.sourcePath!)}
                  >
                    <span className="truncate">{shortenPath(shownServer.sourcePath)}</span>
                  </Button>
                </LabelTooltip>
              ) : null}
            </div>
          </div>

          <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
            {failed ? (
              <div className="flex items-center gap-2 text-xs text-destructive">
                <CircleAlert className="size-3.5" />
                {t('mcp.toolsLoadFailed')}
              </div>
            ) : !detail ? (
              <div className="min-h-32">
                <p className="text-xs text-muted-foreground">{t('mcp.loading')}</p>
              </div>
            ) : detail.tools.length + detail.resources.length + detail.prompts.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('mcp.toolsEmpty')}</p>
            ) : (
              <div className="space-y-4">
                {detail.tools.length > 0 ? (
                  <section>
                    <p className="mb-1.5 text-xs uppercase tracking-wide text-muted-foreground">
                      {t('mcp.toolsSection', { count: detail.tools.length })}
                    </p>
                    <ul className="space-y-2">
                      {detail.tools.map((tool) => (
                        <ToolDetailBlock key={tool.name} tool={tool} />
                      ))}
                    </ul>
                  </section>
                ) : null}
                {detail.resources.length > 0 ? (
                  <section>
                    <p className="mb-1.5 text-xs uppercase tracking-wide text-muted-foreground">
                      {t('mcp.resourcesSection', { count: detail.resources.length })}
                    </p>
                    <ul className="space-y-1.5">
                      {detail.resources.map((resource) => (
                        <li key={resource.uri} className="min-w-0">
                          <p className="truncate font-mono text-xs text-foreground">{resource.name}</p>
                          <p className="mt-0.5 truncate text-caption leading-ui-tight text-muted-foreground">
                            {resource.uri}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                {detail.prompts.length > 0 ? (
                  <section>
                    <p className="mb-1.5 text-xs uppercase tracking-wide text-muted-foreground">
                      {t('mcp.promptsSection', { count: detail.prompts.length })}
                    </p>
                    <ul className="space-y-2">
                      {detail.prompts.map((prompt) => (
                        <li key={prompt.name} className="min-w-0 rounded-xl border border-border-l4 bg-surface-layer-2 px-3 py-2.5">
                          <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs font-medium text-foreground">
                            {prompt.name}
                          </code>
                          {prompt.description ? (
                            <p className="mt-1.5 text-xs leading-ui-tight text-muted-foreground">{prompt.description}</p>
                          ) : null}
                          {prompt.arguments && prompt.arguments.length > 0 ? (
                            <div className="mt-2 border-t app-divider pt-2">
                              <p className="mb-1 text-micro uppercase tracking-wide text-muted-foreground/70">
                                {t('mcp.promptArguments')}
                              </p>
                              <ul className="space-y-1">
                                {prompt.arguments.map((argument) => (
                                  <li key={argument.name} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                                    <code className="font-mono text-foreground">{argument.name}</code>
                                    <span className={argument.required ? 'text-primary' : 'text-muted-foreground/70'}>
                                      {argument.required ? t('settings.toolRequired') : t('settings.toolOptional')}
                                    </span>
                                    {argument.description ? (
                                      <span className="min-w-0 flex-1 text-muted-foreground">{argument.description}</span>
                                    ) : null}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
              </div>
            )}
          </div>
        </div>
      ) : null}
      </CenterMorphModalContent>
    </CenterMorphModal>
  )
}

/** One SDK-registered tool with its JSON-Schema parameters. */
function ToolDetailBlock({ tool }: { tool: McpServerDetailDTO['tools'][number] }) {
  const { t } = useI18n()
  const fields = getToolParameterFields(tool.inputSchema ?? {})
  return (
    <li className="min-w-0 rounded-xl border border-border-l4 bg-surface-layer-2 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <code className="rounded-control bg-muted px-1.5 py-0.5 font-mono text-xs font-medium text-foreground">
          {tool.name}
        </code>
        {tool.exposure ? (
          <span className="rounded-control bg-muted px-1.5 py-0.5 text-micro text-muted-foreground">
            {t(`mcp.exposure.${tool.exposure}` as MessageKey)}
          </span>
        ) : null}
      </div>
      {tool.description ? (
        // Long server-provided prose (context7's instructions are infamous)
        // scrolls inside a bounded area instead of stretching the dialog.
        <FadeScroll className="mt-1.5 max-h-44">
          <p className="text-xs leading-ui-tight text-muted-foreground">{tool.description}</p>
        </FadeScroll>
      ) : null}
      {fields.length > 0 ? (
        <div className="mt-2 divide-y divide-border/60 border-t app-divider">
          {fields.map((field) => (
            <div key={field.name} className="grid gap-2 py-2 sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)]">
              <div className="min-w-0">
                <code className="break-words font-mono text-xs text-foreground">{field.name}</code>
                <p className={cn('mt-0.5 text-micro', field.required ? 'text-primary' : 'text-muted-foreground')}>
                  {field.required ? t('settings.toolRequired') : t('settings.toolOptional')}
                </p>
              </div>
              <div className="min-w-0 space-y-1">
                <code className="block break-words font-mono text-caption text-foreground/80">{field.type}</code>
                {field.description ? (
                  <p className="text-xs leading-ui-tight text-muted-foreground">{field.description}</p>
                ) : null}
                {field.allowedValues ? (
                  <p className="text-caption text-muted-foreground/70">
                    {t('settings.toolAllowedValues')}: <code className="font-mono">{field.allowedValues}</code>
                  </p>
                ) : null}
                {field.defaultValue !== undefined ? (
                  <p className="text-caption text-muted-foreground/70">
                    {t('settings.toolDefaultValue')}: <code className="font-mono">{field.defaultValue}</code>
                  </p>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-1.5 text-caption text-muted-foreground/70">{t('settings.toolNoParameters')}</p>
      )}
    </li>
  )
}
