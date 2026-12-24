import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { CenterMorphModal, CenterMorphModalContent } from '@/components/motion/center-morph-modal'
import { Input } from '@/components/motion/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/motion/select'
import { useI18n } from '@/i18n'
import type { MessageKey } from '@/i18n/locales/en'
import { FORM_FIELD_TITLE, FORM_INPUT_LABEL, FORM_PANEL_TITLE } from '@/lib/form-standard'
import { Archive, Bot, Pencil, Plus } from '@/lib/icons'
import { roomDisplayName } from '@/lib/room-bot-name'
import { ROOM_BOT_PRESET_IDS, ROOM_LIMITS, type RoomBot, type RoomBotInput, type RoomBotPresetId, type RoomError, type RoomModel, type RoomsCatalog } from '../../../../../shared/rooms'
import type { ModelDTO, ThinkingLevel } from '../../../../../shared/types'
import { FadeScroll } from '../FadeScroll'
import { ModelPicker } from '../ModelPicker'
import { SettingsGroup } from './SettingsRow'
import { BotMarket } from './BotMarket'

const ERROR_KEYS: Record<RoomError, MessageKey> = {
  'invalid': 'bots.error.invalid',
  'not-found': 'bots.error.notFound',
  'conflict': 'bots.error.conflict',
  'handle-taken': 'bots.error.handleTaken',
  'in-use': 'bots.error.inUse',
  'paused': 'bots.error.store',
  'busy': 'bots.error.busy',
  'storage': 'bots.error.store'
}

const modelKey = (model: RoomModel | null) => model ? `${model.providerId}/${model.id}` : null

interface Models {
  choices: ModelDTO[]
  defaultModel: RoomModel | null
  suggested: Partial<Record<RoomBotPresetId, RoomModel>>
}

function modelName(model: RoomModel | null, choices: readonly ModelDTO[]): string | undefined {
  if (model === null) return
  return choices.find(choice => choice.providerId === model.providerId && choice.id === model.id)?.name ?? modelKey(model) ?? undefined
}

export function BotsSection({ active }: { active: boolean }) {
  const { t } = useI18n()
  const [catalog, setCatalog] = useState<RoomsCatalog | null>(null)
  const [catalogError, setCatalogError] = useState(false)
  const [models, setModels] = useState<Models>({ choices: [], defaultModel: null, suggested: {} })
  const [modelsError, setModelsError] = useState(false)
  const [edit, setEdit] = useState<{ bot: RoomBot | null; trigger: HTMLButtonElement } | null>(null)
  const [archive, setArchive] = useState<{ bot: RoomBot; trigger: HTMLButtonElement } | null>(null)
  const refreshEpoch = useRef(0)
  const modelEpoch = useRef(0)
  const newButton = useRef<HTMLButtonElement>(null)
  const marketHeading = useRef<HTMLHeadingElement>(null)
  const refresh = useCallback(async () => {
    const epoch = ++refreshEpoch.current
    try {
      const fresh = await window.pi.roomsCatalog()
      if (epoch === refreshEpoch.current) {
        setCatalog(fresh)
        setCatalogError(false)
      }
    } catch {
      if (epoch === refreshEpoch.current) setCatalogError(true)
    }
  }, [])
  const refreshModels = useCallback(async () => {
    const epoch = ++modelEpoch.current
    try {
      const [choices, selection, suggested] = await Promise.all([
        window.pi.models(), window.pi.defaultModel(), window.pi.roomsSuggestedModels().catch(() => ({}))
      ])
      if (epoch === modelEpoch.current) {
        const selectable = choices.filter(model => model.availableInRooms !== false)
        const unavailableDefault = selection && choices.some(model => model.availableInRooms === false && model.providerId === selection.providerId && model.id === selection.modelId)
        setModels({ choices: selectable, suggested, defaultModel: selection && !unavailableDefault ? { providerId: selection.providerId, id: selection.modelId } : null })
        setModelsError(false)
      }
    } catch {
      if (epoch === modelEpoch.current) setModelsError(true)
    }
  }, [])
  useEffect(() => {
    if (!active) return
    const unsubscribe = window.pi.onRoomsEvent(event => {
      if (event.type === 'catalog') void refresh()
    })
    void refresh()
    void refreshModels()
    return () => {
      refreshEpoch.current += 1
      modelEpoch.current += 1
      unsubscribe()
    }
  }, [active, refresh, refreshModels])

  const savedBot = (bot: RoomBot) => {
    setCatalog(current => {
      if (!current) return current
      const previous = current.bots.find(item => item.id === bot.id)
      if (previous && previous.revision >= bot.revision) return current
      const bots = previous ? current.bots.map(item => item.id === bot.id ? bot : item) : [...current.bots, bot]
      return { ...current, bots }
    })
    void refresh()
  }
  const savedTemplate = (template: RoomsCatalog['template']) => {
    setCatalog(current => current && current.template.revision < template.revision ? { ...current, template } : current)
    void refresh()
  }
  const openEditor = (bot: RoomBot | null, trigger: HTMLButtonElement) => {
    void refreshModels()
    setEdit({ bot, trigger })
  }
  const closeEditor = () => {
    setEdit(null)
    edit?.trigger.focus({ preventScroll: true })
  }
  const closeArchive = (removed: boolean) => {
    setArchive(null)
    if (removed) {
      setCatalog(current => current && { ...current, bots: current.bots.filter(bot => bot.id !== archive?.bot.id) })
      void refresh()
      newButton.current?.focus({ preventScroll: true })
    } else archive?.trigger.focus({ preventScroll: true })
  }

  return <div className="space-y-10">
    {catalogError ? <div className="flex items-center gap-3">
      <p role="alert" className="text-sm text-destructive">{t('bots.error.load')}</p>
      <Button variant="ghost" size="sm" onClick={() => void refresh()}>{t('bots.retry')}</Button>
    </div> : null}
    {!catalog ? (!catalogError ? <p role="status" className="text-sm text-muted-foreground">{t('bots.loading')}</p> : null) : <>
      <SharedRoleTemplate template={catalog.template} onSaved={savedTemplate} onConflict={() => void refresh()} />
      <SettingsGroup title={t('bots.profiles')} actions={<>
        <Button variant="outline" size="sm" onClick={() => {
          marketHeading.current?.focus({ preventScroll: true })
          marketHeading.current?.scrollIntoView({ block: 'start' })
        }}>{t('bots.market.title')}</Button>
        <Button ref={newButton} size="sm" onClick={event => openEditor(null, event.currentTarget)}>
          <Plus aria-hidden="true" className="size-4" />{t('bots.create')}
        </Button>
      </>}>
        {catalog.bots.length ? <ul className="divide-y-(length:--app-frame-width) divide-border-l2">
          {catalog.bots.map(bot => {
            const displayName = roomDisplayName(bot, t)
            const description = bot.presetId ? t(`bots.market.${bot.presetId}.description`) : bot.description
            const name = modelName(bot.model ?? (bot.presetId ? models.suggested[bot.presetId] ?? null : null), models.choices)
            return <li key={bot.id} className="flex min-w-0 items-center gap-3 py-3.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-capsule bg-accent text-accent-foreground">
                <Bot aria-hidden="true" className="size-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="min-w-0 break-words text-sm text-foreground">{displayName}</span>
                  <span className="text-xs text-muted-foreground">@{bot.handle}</span>
                </div>
                {description ? <p className="mt-0.5 truncate text-xs text-muted-foreground" title={description}>{description}</p> : null}
              </div>
              <span className="hidden min-w-0 max-w-[35%] shrink-0 truncate text-xs text-muted-foreground sm:inline" title={name}>
                {name ?? t(bot.presetId ? 'bots.automaticModel' : 'bots.defaultModel')}
              </span>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" size="icon" aria-label={t('bots.editNamed', { name: displayName })} onClick={event => openEditor(bot, event.currentTarget)}>
                  <Pencil aria-hidden="true" className="size-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label={t('bots.archiveNamed', { name: displayName })} onClick={event => setArchive({ bot, trigger: event.currentTarget })}>
                  <Archive aria-hidden="true" className="size-4" />
                </Button>
              </div>
            </li>
          })}
        </ul> : <p className="py-6 text-sm text-muted-foreground">{t('bots.empty')}</p>}
      </SettingsGroup>
      <BotMarket bots={catalog.bots} onAdded={savedBot} headingRef={marketHeading}
        modelNames={Object.fromEntries(ROOM_BOT_PRESET_IDS.map(presetId => [presetId, modelName(models.suggested[presetId] ?? null, models.choices)]))} />
      {edit && active ? <BotEditor seed={edit.bot} latest={edit.bot ? catalog.bots.find(bot => bot.id === edit.bot?.id) : undefined}
        models={models} modelsError={modelsError} onRetryModels={() => void refreshModels()} onSaved={savedBot}
        onConflict={() => void refresh()} onClose={closeEditor} /> : null}
      {archive && active ? <ArchiveBot bot={archive.bot} onClose={closeArchive} /> : null}
    </>}
  </div>
}

function SharedRoleTemplate({ template, onSaved, onConflict }: {
  template: RoomsCatalog['template']
  onSaved: (template: RoomsCatalog['template']) => void
  onConflict: () => void
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<RoomsCatalog['template'] | null>(null)
  const [error, setError] = useState<RoomError | null>(null)
  const pending = useRef<RoomsCatalog['template'] | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const writing = useRef(false)
  const [saving, setSaving] = useState(false)
  const stale = !saving && draft !== null && draft.revision !== template.revision
  const formError = stale ? 'conflict' : error

  const save = useCallback(async () => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    const next = pending.current
    if (!next || writing.current) return
    writing.current = true
    setSaving(true)
    setError(null)
    try {
      const result = await window.pi.roomsSetTemplate({ text: next.text, expectedRevision: next.revision })
      if (!result.ok) {
        setError(result.code)
        if (result.code === 'conflict') onConflict()
        return
      }
      // Edits made during the write must use the newly committed revision.
      const saved = { ...next, revision: next.revision + 1 }
      pending.current = pending.current?.text === saved.text ? null : { ...saved, text: pending.current!.text }
      setDraft(pending.current)
      onSaved(saved)
    } catch {
      setError('storage')
      return
    } finally {
      writing.current = false
      setSaving(false)
    }
    if (pending.current && timer.current === undefined) void save()
  }, [onSaved, onConflict])

  const flush = useRef(save)
  useEffect(() => { flush.current = save }, [save])
  useEffect(() => () => {
    if (timer.current !== undefined) void flush.current()
  }, [])

  return <SettingsGroup divided={false} title={t('bots.template')} description={t('bots.templateHint')}>
    <div className="space-y-3" onBlur={() => { if (timer.current !== undefined) void save() }}>
      <Input multiline rows={4} value={draft?.text ?? template.text} maxLength={ROOM_LIMITS.prompt}
        aria-label={t('bots.template')} placeholder={t('bots.templatePlaceholder')} classNames={{ input: 'text-sm' }}
        onChange={text => {
          window.clearTimeout(timer.current)
          pending.current = !writing.current && text === template.text ? null : { text, revision: pending.current?.revision ?? template.revision }
          setDraft(pending.current)
          setError(null)
          timer.current = pending.current && !stale ? window.setTimeout(save, 500) : undefined
        }} />
      {formError ? <div className="flex flex-wrap items-center justify-end gap-2">
        <p role="alert" className="mr-auto text-xs text-destructive">{t(ERROR_KEYS[formError])}</p>
        <Button variant="ghost" size="sm" onClick={() => {
          pending.current = null
          setDraft(null)
          setError(null)
        }}>{t('bots.loadSaved')}</Button>
        {formError !== 'conflict' ? <Button size="sm" onClick={() => void save()}>{t('rooms.retry')}</Button> : null}
      </div> : null}
    </div>
  </SettingsGroup>
}

type BotDraft = Omit<RoomBotInput, 'name' | 'nameChanged'> & { name: string | null }

function fields(bot: RoomBot | null): BotDraft {
  return bot ? { id: bot.id, expectedRevision: bot.revision, name: bot.namePresetId ? null : bot.name, handle: bot.handle, description: bot.description,
    prompt: bot.prompt, model: bot.model, thinkingLevel: bot.thinkingLevel }
    : { name: '', handle: '', description: '', prompt: '', model: null, thinkingLevel: null }
}

function BotEditor({ seed, latest, models, modelsError, onRetryModels, onSaved, onConflict, onClose }: {
  seed: RoomBot | null
  latest?: RoomBot
  models: Models
  modelsError: boolean
  onRetryModels: () => void
  onSaved: (bot: RoomBot) => void
  onConflict: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [baseBot, setBaseBot] = useState(seed)
  const [draft, setDraft] = useState(() => fields(seed))
  const [saving, setSaving] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const [error, setError] = useState<RoomError | null>(null)
  const [discard, setDiscard] = useState(false)
  const firstField = useRef<HTMLInputElement>(null)
  const focusFirstField = useCallback((input: HTMLInputElement | null) => {
    firstField.current = input
    input?.focus({ preventScroll: true })
  }, [])
  const priorFocus = useRef<HTMLElement | null>(null)
  const title = t(seed ? 'bots.edit' : 'bots.create')
  const base = fields(baseBot)
  const name = draft.name ?? (baseBot ? roomDisplayName(baseBot, t) : '')
  const dirty = JSON.stringify(base) !== JSON.stringify(draft)
  const removed = Boolean(seed && !latest)
  const stale = Boolean(latest && latest.revision !== base.expectedRevision)
  const inheritedModel = seed?.presetId ? models.suggested[seed.presetId] ?? null : models.defaultModel
  const inheritedName = !draft.model && seed?.presetId ? modelName(inheritedModel, models.choices) : undefined
  const effectiveModel = modelKey(draft.model ?? inheritedModel)
  const selected = models.choices.find(choice => modelKey(choice) === effectiveModel)
  const levels: readonly ThinkingLevel[] = selected?.thinkingLevels?.length ? selected.thinkingLevels : selected?.reasoning === false ? ['off'] : []
  const currentLevel = draft.thinkingLevel
  const displayLevels = currentLevel && !levels.includes(currentLevel) ? [...levels, currentLevel] : levels
  const handle = draft.handle.trim().toLowerCase()
  const validHandle = /^[a-z][a-z0-9_-]{0,31}$/.test(handle) && handle !== 'all' && handle !== 'me'
  const validName = name.trim().length > 0
  const change = (next: Partial<BotDraft>) => {
    setDraft(current => ({ ...current, ...next }))
    setError(null)
  }
  const changeModel = (model: RoomModel | null) => {
    const identity = modelKey(model ?? inheritedModel)
    const choice = models.choices.find(item => modelKey(item) === identity)
    const level = currentLevel && choice?.thinkingLevels?.includes(currentLevel) ? currentLevel : null
    change({ model, thinkingLevel: level })
  }
  const requestClose = () => {
    if (saving) return
    if (!dirty) return onClose()
    priorFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setDiscard(true)
  }
  const reload = () => {
    if (!latest) return
    const next = fields(latest)
    setBaseBot(latest)
    setDraft(next)
    setError(null)
    setAttempted(false)
  }
  const save = async () => {
    if (saving || stale || removed || !dirty) return
    setAttempted(true)
    if (!validName || !validHandle) return
    setSaving(true)
    setError(null)
    try {
      const result = await window.pi.roomsSaveBot({
        ...draft, name: draft.name?.trim() ?? baseBot?.name ?? '', handle,
        ...(base.name === null && draft.name !== null ? { nameChanged: true } : {})
      })
      if (result.ok) {
        onSaved(result.value)
        onClose()
      } else {
        setError(result.code)
        if (result.code === 'conflict' || result.code === 'not-found') onConflict()
      }
    } catch {
      setError('storage')
    } finally {
      setSaving(false)
    }
  }
  const formError = removed ? 'not-found' : stale ? 'conflict' : error

  return <>
    <CenterMorphModal open onOpenChange={open => { if (!open) requestClose() }}>
      <CenterMorphModalContent ariaLabel={title} closeButtonLabel={t('common.close')} initialFocusRef={firstField}
        dismissible={!saving} suspended={discard} showCloseButton={!saving} className="flex max-h-[calc(100vh-4rem)] max-w-2xl flex-col p-5">
        <h2 className={`mb-4 pr-8 ${FORM_PANEL_TITLE}`}>{title}</h2>
        <form onSubmit={event => { event.preventDefault(); void save() }} className="flex min-h-0 flex-col">
          <FadeScroll className="min-h-0 p-1">
            <div data-form-items className="grid gap-5 md:grid-cols-2">
              <Input ref={focusFirstField} label={t('bots.name')} value={name} classNames={FORM_INPUT_LABEL}
                disabled={saving} maxLength={ROOM_LIMITS.name} error={attempted && !validName ? t('bots.error.name') : undefined}
                onChange={value => change({ name: base.name === null && baseBot && value.trim() === roomDisplayName(baseBot, t) ? null : value })} />
              <div className="flex min-w-0 flex-col gap-1.5">
                <Input label={t('bots.handle')} value={draft.handle} classNames={FORM_INPUT_LABEL} leftIcon={<span aria-hidden="true">@</span>}
                  disabled={saving} maxLength={ROOM_LIMITS.handle} autoCapitalize="none" spellCheck={false}
                  error={attempted && !validHandle ? t('bots.error.handle') : undefined} onChange={value => change({ handle: value })} />
                <p className="text-caption text-muted-foreground">{t('bots.handleHint')}</p>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className={FORM_FIELD_TITLE}>{t('bots.model')}</span>
                <ModelPicker models={models.choices} value={modelKey(draft.model)} onChange={model => changeModel({ providerId: model.providerId, id: model.id })}
                  onInheritModel={() => changeModel(null)} inheritLabel={t(seed?.presetId ? 'bots.automaticModel' : 'bots.defaultModel')} unknownModelLabel={modelKey(draft.model) ?? undefined}
                  ariaLabel={t('bots.model')} disabled={saving} panelId="bot-settings-model-picker" portal fluidLabels textClassName="text-sm"
                  className="w-full min-w-0" triggerClassName="w-full" />
                {inheritedName ? <p className="truncate text-caption text-muted-foreground" title={inheritedName}>{inheritedName}</p> : null}
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className={FORM_FIELD_TITLE}>{t('bots.thinking')}</span>
                <Select value={currentLevel ?? 'default'} disabled={saving} textClassName="text-sm"
                  onValueChange={value => change({ thinkingLevel: displayLevels.find(level => level === value) ?? null })}>
                  <SelectTrigger aria-label={t('bots.thinking')}><SelectValue /></SelectTrigger>
                  <SelectContent portal>
                    <SelectItem value="default">{t('bots.defaultThinking')}</SelectItem>
                    {displayLevels.map(level => <SelectItem key={level} value={level} disabled={!levels.includes(level)}>{t(`thinking.${level}`)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {modelsError ? <div className="flex items-center gap-2 md:col-span-2">
                <p role="alert" className="text-xs text-destructive">{t('bots.error.models')}</p>
                <Button variant="ghost" size="sm" onClick={onRetryModels}>{t('bots.retry')}</Button>
              </div> : null}
              <div className="space-y-1.5 md:col-span-2">
                <Input label={t('bots.description')} value={seed?.presetId ? t(`bots.market.${seed.presetId}.description`) : draft.description}
                  classNames={FORM_INPUT_LABEL} multiline rows={2} disabled={saving} readOnly={Boolean(seed?.presetId)}
                  maxLength={ROOM_LIMITS.description} placeholder={t('bots.descriptionPlaceholder')}
                  onChange={seed?.presetId ? undefined : description => change({ description })} />
                {seed?.presetId ? <p className="text-caption text-muted-foreground">{t('bots.descriptionMarketHint')}</p> : null}
              </div>
              <Input label={t('bots.prompt')} value={draft.prompt} classNames={FORM_INPUT_LABEL} className="md:col-span-2"
                multiline rows={5} disabled={saving} maxLength={ROOM_LIMITS.prompt} placeholder={t('bots.promptPlaceholder')}
                onChange={prompt => change({ prompt })} />
            </div>
          </FadeScroll>
          {formError ? <div className="mt-2 flex flex-wrap items-center gap-2">
            <p role="alert" className="text-xs text-destructive">{t(ERROR_KEYS[formError])}</p>
            {stale ? <Button variant="ghost" size="sm" onClick={reload}>{t('bots.loadSaved')}</Button> : null}
          </div> : null}
          <div className="mt-4 flex shrink-0 justify-end gap-2">
            <Button variant="ghost" size="sm" disabled={saving} onClick={requestClose}>{t('common.cancel')}</Button>
            <Button type="submit" variant="primary" size="sm" disabled={saving || stale || removed || !dirty}>{t(saving ? 'common.saving' : 'common.save')}</Button>
          </div>
        </form>
      </CenterMorphModalContent>
    </CenterMorphModal>
    {discard ? <BotConfirmation title={t('bots.discardTitle')} action={t('bots.discard')} onConfirm={onClose}
      onClose={() => {
        setDiscard(false)
        requestAnimationFrame(() => priorFocus.current?.focus({ preventScroll: true }))
      }} /> : null}
  </>
}

function ArchiveBot({ bot, onClose }: { bot: RoomBot; onClose: (removed: boolean) => void }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<RoomError | null>(null)
  const confirm = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await window.pi.roomsArchiveBot({ id: bot.id, expectedRevision: bot.revision })
      if (result.ok) onClose(true)
      else setError(result.code)
    } catch {
      setError('storage')
    } finally {
      setBusy(false)
    }
  }
  return <BotConfirmation title={t('bots.archiveNamed', { name: roomDisplayName(bot, t) })} description={t('bots.archiveHint')}
    action={t('bots.archive')} busy={busy} error={error ? t(ERROR_KEYS[error]) : undefined}
    onConfirm={() => void confirm()} onClose={() => onClose(false)} />
}

function BotConfirmation({ title, description, action, busy, error, onClose, onConfirm }: {
  title: string; description?: string; action: string; busy?: boolean; error?: string; onClose: () => void; onConfirm: () => void
}) {
  const { t } = useI18n()
  const cancel = useRef<HTMLButtonElement>(null)
  // The modal portal mounts after its opener. Focus when its Cancel control is attached.
  const focusCancel = useCallback((button: HTMLButtonElement | null) => {
    cancel.current = button
    button?.focus({ preventScroll: true })
  }, [])
  return <CenterMorphModal open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <CenterMorphModalContent ariaLabel={title} initialFocusRef={cancel} dismissible={!busy} showCloseButton={false} className="max-w-md p-5">
      <h2 className={FORM_PANEL_TITLE}>{title}</h2>
      {description ? <p className="mt-2 text-sm text-muted-foreground">{description}</p> : null}
      {error ? <p role="alert" className="mt-2 text-xs text-destructive">{error}</p> : null}
      <div className="mt-5 flex justify-end gap-2">
        <Button ref={focusCancel} variant="outline" size="sm" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="destructive" size="sm" disabled={busy} onClick={onConfirm}>{action}</Button>
      </div>
    </CenterMorphModalContent>
  </CenterMorphModal>
}
