import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { CheckCircle2, KeyRound, Loader2, Pencil, RefreshCw, Search, Trash2 } from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { Input } from '@/components/motion/input'
import { Tooltip } from '@/components/motion/tooltip'
import { EASE_OUT } from '@/lib/ease'
import { useI18n } from '@/i18n'
import type { DefaultModelDTO, ModelDTO, ProviderDTO } from '../../../../../shared/types'
import type { VisionModelSelection } from '../../../../../shared/vision'
import type { SessionNamingModelSelection } from '../../../../../shared/session-naming'
import { ProviderIcon } from '../ProviderIcon'
import { ModelPicker } from '../ModelPicker'
import { useModelsConfig } from './providers/use-models-config'
import { ProviderDetail } from './providers/ProviderDetail'
import { AddProviderMenu } from './providers/AddProviderMenu'
import { CustomProviderView } from './providers/CustomProviderView'
import { ProviderDialog, ProviderNotice } from './providers/ProviderUi'
import { SettingsHeader } from './SettingsHeader'
import { SettingsGroup, SettingsRow } from './SettingsRow'

const DEFAULT_MODEL_SLOTS = [
  { id: 'main', label: 'settings.mainDefaultModel', reserved: false },
  { id: 'vision', label: 'settings.visionDefaultModel', reserved: false },
  { id: 'naming', label: 'settings.sessionNamingModel', reserved: false },
  { id: 'advisor', label: 'settings.advisorDefaultModel', reserved: true }
] as const

/** Connection overview → provider editor / custom connection creation. */
export function ProvidersSection() {
  const { t } = useI18n()
  const [providers, setProviders] = useState<ProviderDTO[]>([])
  const [models, setModels] = useState<ModelDTO[]>([])
  const [defaultModel, setDefaultModel] = useState<DefaultModelDTO | null>(null)
  const [visionModel, setVisionModel] = useState<VisionModelSelection | null>(null)
  const [visionSaving, setVisionSaving] = useState(false)
  const [namingModel, setNamingModel] = useState<SessionNamingModelSelection | null>(null)
  const [namingSaving, setNamingSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [readError, setReadError] = useState<string | null>(null)
  const [selection, setSelection] = useState<string | null>(null)
  const [addingCustom, setAddingCustom] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ProviderDTO | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const cancelDeleteRef = useRef<HTMLButtonElement>(null)
  const [query, setQuery] = useState('')
  const cfg = useModelsConfig()
  const reduce = useReducedMotion()
  const sectionRef = useRef<HTMLDivElement>(null)
  const refreshEpoch = useRef(0)

  useLayoutEffect(() => {
    sectionRef.current?.closest('[data-settings-scrollport]')?.scrollTo({ top: 0 })
  }, [selection, addingCustom])

  const refresh = useCallback(async () => {
    const epoch = ++refreshEpoch.current
    setLoading(true)
    try {
      const [providerRows, modelRows, defaults, vision, naming] = await Promise.allSettled([
        window.pi.providers(), window.pi.models(), window.pi.defaultModel(), window.pi.visionModel(), window.pi.sessionNamingModel()
      ])
      if (epoch !== refreshEpoch.current) return
      if (providerRows.status === 'fulfilled') setProviders(providerRows.value)
      if (modelRows.status === 'fulfilled') setModels(modelRows.value)
      if (defaults.status === 'fulfilled') setDefaultModel(defaults.value)
      if (vision.status === 'fulfilled') setVisionModel(vision.value)
      if (naming.status === 'fulfilled') setNamingModel(naming.value)
      const failure = [providerRows, modelRows, defaults, vision, naming].find(result => result.status === 'rejected')
      setReadError(failure?.status === 'rejected'
        ? failure.reason instanceof Error ? failure.reason.message : String(failure.reason) : null)
    } catch (error) {
      if (epoch === refreshEpoch.current) setReadError(error instanceof Error ? error.message : String(error))
    } finally {
      if (epoch === refreshEpoch.current) setLoading(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => { if (cfg.savedAt > 0) void refresh() }, [cfg.savedAt, refresh])

  const requestDelete = (provider: ProviderDTO) => {
    setDeleteError(null)
    setDeleteTarget(provider)
  }

  const deleteProvider = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      // Finish outstanding whole-file edits before removing the entry on disk.
      if (!await cfg.flush()) {
        setDeleteError(t('settings.providerSaveBeforeContinue'))
        return
      }
      try {
        await window.pi.deleteProvider(deleteTarget.id)
        setSelection(null)
      } finally {
        // Even a partial failure can change credentials or the on-disk draft.
        await Promise.all([cfg.reload(), refresh()])
      }
      setDeleteTarget(null)
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : String(error))
    } finally {
      setDeleting(false)
    }
  }

  const applyDefaultModel = async (model: ModelDTO) => {
    try {
      await window.pi.setDefaultModel(model.providerId, model.id)
      setDefaultModel({ providerId: model.providerId, modelId: model.id })
    } catch (error) {
      setReadError(error instanceof Error ? error.message : String(error))
    }
  }

  const applyVisionModel = async (model: ModelDTO | null) => {
    setVisionSaving(true)
    ++refreshEpoch.current
    try {
      setVisionModel(await window.pi.setVisionModel(model ? { providerId: model.providerId, modelId: model.id } : null))
      setReadError(null)
    } catch { setReadError(t('vision.settingsFailed')) }
    finally { setVisionSaving(false); setLoading(false) }
  }

  const applyNamingModel = async (model: ModelDTO | null) => {
    setNamingSaving(true)
    ++refreshEpoch.current
    try {
      setNamingModel(await window.pi.setSessionNamingModel(model ? { providerId: model.providerId, modelId: model.id } : null))
      setReadError(null)
    } catch { setReadError(t('settings.sessionNamingModelFailed')) }
    finally { setNamingSaving(false); setLoading(false) }
  }

  const sorted = useMemo(() => [...providers].sort(
    (a, b) => Number(b.authenticated) - Number(a.authenticated) || a.name.localeCompare(b.name)
  ), [providers])
  const configured = sorted.filter(p => p.authenticated || p.custom)
  const unconfigured = sorted.filter(p => !p.authenticated && !p.custom)
  const keyword = query.trim().toLocaleLowerCase()
  const shown = configured.filter(p => !keyword || (p.name + ' ' + p.id).toLocaleLowerCase().includes(keyword))

  const defaultValue = defaultModel ? defaultModel.providerId + '/' + defaultModel.modelId : null
  const visionValue = visionModel ? visionModel.providerId + '/' + visionModel.modelId : null
  const namingValue = namingModel ? namingModel.providerId + '/' + namingModel.modelId : null
  const visionModels = models.filter(model => model.input.includes('image'))
  const selected = selection ? providers.find(p => p.id === selection) : null
  const goBack = () => { setSelection(null); setAddingCustom(false); void refresh() }

  return (
    <div ref={sectionRef} data-provider-settings className="space-y-6">
      {(cfg.saveError && !addingCustom) || cfg.loadError || readError ? (
        <ProviderNotice tone="error" action={
          <Button variant="ghost" size="sm" onClick={() => {
            if (cfg.loadError) void cfg.reload()
            if (cfg.saveError) void cfg.flush()
            if (readError) void refresh()
          }}>{t('settings.providerRetry')}</Button>
        }>
          {t(cfg.loadError || readError ? 'settings.providerLoadFailed' : 'settings.saveFailed')}: {cfg.saveError || cfg.loadError || readError}
        </ProviderNotice>
      ) : null}

      <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={selected ? 'detail-' + selected.id : addingCustom ? 'create' : 'overview'}
          initial={{ opacity: 0, x: reduce ? 0 : 10 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: reduce ? 0 : -10 }}
          transition={reduce ? { duration: 0 } : { duration: 0.16, ease: EASE_OUT }}
        >
          {selected ? (
            <ProviderDetail
              provider={selected} config={cfg.config} mutate={cfg.mutate} flush={cfg.flush}
              savedAt={cfg.savedAt} saving={cfg.saving} onBack={goBack} onRefresh={refresh} onDelete={requestDelete}
            />
          ) : addingCustom ? (
            <CustomProviderView
              config={cfg.config} mutate={cfg.mutate} flush={cfg.flush}
              saveError={cfg.saveError}
              providerIds={providers.map(p => p.id)}
              onBack={goBack}
              onCreated={async id => { await refresh(); setAddingCustom(false); setSelection(id) }}
            />
          ) : (
            <div className="space-y-6">
              <SettingsHeader
                title={t('settings.providers')}
                description={t('settings.providersDesc')}
                actions={<>
                  <Tooltip content={t('settings.refreshProviders')}>
                    <Button variant="ghost" size="icon" disabled={loading} aria-label={t('settings.refreshProviders')} onClick={() => void refresh()}>
                      {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                    </Button>
                  </Tooltip>
                  <AddProviderMenu providers={unconfigured} onSelect={setSelection} onCustom={() => setAddingCustom(true)} />
                </>}
              />

              <SettingsGroup
                divided={false}
                title={t('settings.providerConnections')}
                description={t('settings.providerConnectionsHint')}
                actions={configured.length > 0 ? (
                  <Input
                    type="search"
                    classNames={{ input: 'text-sm' }}
                    aria-label={t('settings.searchProviders')}
                    placeholder={t('settings.searchProviders')}
                    value={query}
                    onChange={setQuery}
                    leftIcon={<Search />}
                    spellCheck={false}
                    autoComplete="off"
                    className="w-56 max-w-full"
                  />
                ) : null}
              >
                <div>
                  {shown.map(provider => (
                    <div key={provider.id} data-provider-connection={provider.id} className="flex min-w-0 items-center gap-3 py-2">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                        <div className="flex min-w-0 flex-[1_1_10rem] items-center gap-2">
                          <ProviderIcon providerId={provider.id} name={provider.name} size={18} />
                          <span className="truncate text-sm text-foreground" title={provider.name}>{provider.name}</span>
                          {provider.custom && !provider.builtin ? (
                            <span className="shrink-0 rounded-capsule bg-muted px-1.5 py-0.5 text-micro text-muted-foreground">{t('settings.providerCustomBadge')}</span>
                          ) : null}
                        </div>
                        <span className="text-xs tabular-nums text-muted-foreground">{t('settings.providerModelCount', { count: provider.modelCount })}</span>
                        <span className={'flex items-center gap-1.5 text-xs ' + (provider.authenticated ? 'text-success-text' : 'text-muted-foreground')}>
                          {provider.authenticated ? <CheckCircle2 className="size-3.5" /> : <KeyRound className="size-3.5" />}
                          {t(provider.authenticated ? 'auth.connected' : 'settings.providerNeedsSetup')}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Tooltip content={t('settings.viewProvider', { name: provider.name })}>
                          <Button variant="ghost" size="icon" aria-label={t('settings.viewProvider', { name: provider.name })}
                            onClick={() => setSelection(provider.id)}>
                            <Pencil className="size-4" />
                          </Button>
                        </Tooltip>
                        <Tooltip content={t('settings.deleteNamedProvider', { name: provider.name })}>
                          <Button variant="destructive" size="icon" aria-label={t('settings.deleteNamedProvider', { name: provider.name })}
                            className="text-muted-foreground hover:text-destructive" disabled={!cfg.config} onClick={() => requestDelete(provider)}>
                            <Trash2 className="size-4" />
                          </Button>
                        </Tooltip>
                      </div>
                    </div>
                  ))}
                  {loading && configured.length === 0 ? (
                    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" />{t('settings.loadingModels')}
                    </div>
                  ) : shown.length === 0 ? (
                    <div className="px-5 py-10 text-center">
                      <KeyRound className="mx-auto mb-3 size-6 text-muted-foreground" />
                      <p className="text-sm text-foreground">{t(configured.length === 0 ? 'settings.noProviders' : 'settings.addProviderEmpty')}</p>
                      {configured.length === 0 ? <p className="mt-1.5 text-xs text-muted-foreground">{t('settings.providerEmptyHint')}</p> : null}
                    </div>
                  ) : null}
                </div>
              </SettingsGroup>

              <SettingsGroup title={t('settings.defaultModel')} description={t('settings.defaultModelsHint')}>
                {DEFAULT_MODEL_SLOTS.map(slot => (
                  <SettingsRow key={slot.id} data-default-model-slot={slot.id} label={t(slot.label)} controlClassName="w-56 max-w-[55%]">
                    <ModelPicker
                      models={slot.reserved ? [] : slot.id === 'vision' ? visionModels : models}
                      value={slot.reserved ? null : slot.id === 'vision' ? visionValue : slot.id === 'naming' ? namingValue : defaultValue}
                      onChange={slot.id === 'vision' ? applyVisionModel : slot.id === 'naming' ? applyNamingModel : applyDefaultModel}
                      onInheritModel={slot.id === 'vision' ? () => void applyVisionModel(null) : slot.id === 'naming' ? () => void applyNamingModel(null) : undefined}
                      ariaLabel={t(slot.label)}
                      inheritLabel={t(slot.reserved ? 'settings.defaultModelReserved' : slot.id === 'vision' ? 'vision.disabled' : slot.id === 'naming' ? 'settings.sessionNamingModelAuto' : 'settings.defaultModelAuto')}
                      unknownModelLabel={(slot.id === 'vision' ? visionValue : slot.id === 'naming' ? namingValue : defaultValue) ?? undefined}
                      panelId={'default-model-picker-' + slot.id}
                      textClassName="text-sm"
                      fluidLabels
                      disabled={slot.reserved || (slot.id === 'vision' && (loading || visionSaving)) || (slot.id === 'naming' && (loading || namingSaving))}
                      portal
                    />
                  </SettingsRow>
                ))}
              </SettingsGroup>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <ProviderDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} busy={deleting}
        title={t('settings.confirmDeleteProviderTitle')} initialFocusRef={cancelDeleteRef} className="max-w-md"
        footer={<div className="flex justify-end gap-2">
          <Button ref={cancelDeleteRef} variant="ghost" size="sm" disabled={deleting} onClick={() => setDeleteTarget(null)}>{t('common.cancel')}</Button>
          <Button variant="destructive" size="sm" disabled={deleting || !cfg.config} onClick={() => void deleteProvider()}>
            {deleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}{t('common.delete')}
          </Button>
        </div>}
      >
        <p className="break-words leading-ui text-muted-foreground">
          {deleteTarget && t('settings.confirmDeleteProviderMessage', { name: deleteTarget.name })}
        </p>
        {deleteError ? <div className="mt-3"><ProviderNotice tone="error">{deleteError}</ProviderNotice></div> : null}
      </ProviderDialog>
    </div>
  )
}
