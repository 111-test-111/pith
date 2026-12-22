import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { Button } from '@/components/motion/button'
import { CenterMorphModal, CenterMorphModalContent } from '@/components/motion/center-morph-modal'
import { Tooltip } from '@/components/motion/tooltip'
import { useI18n } from '@/i18n'
import { ArrowLeft, Discuss, PanelLeftClose, PanelLeftOpen, Plus, RefreshCw } from '@/lib/icons'
import { cn } from '@/lib/utils'
import type { RoomError, RoomsCatalog, RoomSummary } from '../../../../../shared/rooms'
import type { ModelDTO } from '../../../../../shared/types'
import { FadeScroll } from '../FadeScroll'
import { PanelResizeHandle } from '../PanelResizeHandle'
import { WindowTitlebar } from '../WindowTitlebar'
import { WorkspacePage } from '../WorkspacePage'
import { EMPTY_ROOM_DRAFT, type RoomDraft } from './RoomComposer'
import { RoomConversation } from './RoomConversation'
import { RoomEditor } from './RoomEditor'
import { useRoomListPanel } from './use-room-list-panel'
import './rooms.css'

export function RoomsView({ open, models, onBack, onOpenBots }: {
  open: boolean
  models: readonly ModelDTO[]
  onBack: () => void
  onOpenBots: () => void
}) {
  const { t } = useI18n()
  const [catalog, setCatalog] = useState<RoomsCatalog | null>(null)
  const [catalogError, setCatalogError] = useState(false)
  const [actionError, setActionError] = useState<RoomError | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileDetail, setMobileDetail] = useState(false)
  const [listOpen, setListOpen] = useState(true)
  const [editor, setEditor] = useState<{ room: RoomSummary | null } | null>(null)
  const [archive, setArchive] = useState<RoomSummary | null>(null)
  const [drafts, setDrafts] = useState<Record<string, RoomDraft>>({})
  const [botFilters, setBotFilters] = useState<Record<string, string[] | null>>({})
  const loadVersion = useRef(0)
  const visible = useRef(false)
  const inFlightArchive = useRef(false)
  const archiveCancel = useRef<HTMLButtonElement>(null)
  const archiveTrigger = useRef<HTMLButtonElement | null>(null)
  const listToggle = useRef<HTMLButtonElement>(null)
  const selected = catalog?.rooms.find(room => room.id === selectedId) ?? catalog?.rooms[0]
  const activeId = selected?.id
  const listPanel = useRoomListPanel(open && listOpen && !!activeId)

  const refresh = useCallback(async () => {
    const version = ++loadVersion.current
    try {
      const next = await window.pi.roomsCatalog()
      if (visible.current && version === loadVersion.current) {
        setCatalog(next)
        setCatalogError(false)
      }
    } catch {
      if (visible.current && version === loadVersion.current) setCatalogError(true)
    }
  }, [])
  const refreshAfterChange = useCallback(() => { void refresh() }, [refresh])

  useEffect(() => {
    if (!open) return
    visible.current = true
    const off = window.pi.onRoomsEvent(event => {
      if (event.type === 'catalog') void refresh()
    })
    void refresh()
    return () => {
      visible.current = false
      ++loadVersion.current
      off()
    }
  }, [open, refresh])

  const onDraftChange = useCallback((update: (current: RoomDraft) => RoomDraft) => {
    if (!activeId) return
    setDrafts(current => {
      const draft = current[activeId] ?? EMPTY_ROOM_DRAFT
      const next = update(draft)
      return next === draft ? current : { ...current, [activeId]: next }
    })
  }, [activeId])

  const onBotFilterChange = useCallback((ids: string[] | null) => {
    if (activeId) setBotFilters(current => ({ ...current, [activeId]: ids }))
  }, [activeId])

  const showRoom = (roomId: string) => {
    setSelectedId(roomId)
    setMobileDetail(true)
    setActionError(null)
  }

  const saveRoom = (room: RoomSummary) => {
    setEditor(null)
    setCatalog(current => current && {
      ...current, rooms: [room, ...current.rooms.filter(item => item.id !== room.id)]
    })
    showRoom(room.id)
    void refresh()
  }

  const archiveRoom = async (room: RoomSummary) => {
    if (inFlightArchive.current) return
    inFlightArchive.current = true
    setActionError(null)
    try {
      const result = await window.pi.roomsArchiveRoom({ id: room.id, expectedRevision: room.revision })
      if (!result.ok) { setActionError(result.code); return }
      setCatalog(current => current && { ...current, rooms: current.rooms.filter(item => item.id !== room.id) })
      setDrafts(({ [room.id]: _archived, ...rest }) => rest)
      setBotFilters(({ [room.id]: _archived, ...rest }) => rest)
      if (selectedId === room.id || selected?.id === room.id) {
        setSelectedId(null)
        setMobileDetail(false)
      }
    } catch { setActionError('storage') }
    finally { inFlightArchive.current = false; void refresh() }
  }

  const manageBots = () => { setEditor(null); onOpenBots() }
  const closeArchive = () => {
    setArchive(null)
    requestAnimationFrame(() => archiveTrigger.current?.focus({ preventScroll: true }))
  }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <WorkspacePage data-rooms-view>
          <WindowTitlebar className="gap-1.5 border-b border-border/50">
            <Button variant="ghost" size="icon" aria-label={t('rooms.back')} onClick={onBack}><ArrowLeft className="size-4" aria-hidden="true" /></Button>
            <h1 className="flex min-w-0 items-center gap-2 px-1 text-sm font-medium text-foreground">
              <Discuss className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{t('rooms.title')}</span>
            </h1>
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              <Button variant="ghost" size="sm" onClick={manageBots} className="rooms-manage-bots">{t('rooms.manageBots')}</Button>
              <Button variant="primary" size="sm" disabled={!catalog} className="gap-1.5" onClick={() => setEditor({ room: null })}>
                <Plus className="size-3.5" aria-hidden="true" />{t('rooms.new')}
              </Button>
            </div>
          </WindowTitlebar>
          {actionError && <p role="alert" className="border-b border-border/60 px-5 py-2 text-sm text-destructive">{t(`rooms.error.${actionError}`)}</p>}
          <div className={cn('rooms-layout flex min-h-0 flex-1', mobileDetail && selected && 'rooms-show-detail')}>
            {catalogError && !catalog ? (
              <div className="grid min-w-0 flex-1 place-items-center p-5 text-center">
                <div className="space-y-2">
                  <p role="alert" className="text-sm text-destructive">{t('rooms.catalogError')}</p>
                  <Button variant="outline" size="sm" onClick={() => void refresh()}>
                    <RefreshCw className="size-3.5" aria-hidden="true" />{t('rooms.retry')}
                  </Button>
                </div>
              </div>
            ) : !catalog || !catalog.rooms.length ? (
              <div className="grid min-w-0 flex-1 place-items-center p-5 text-center">
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground" role="status">{t(catalog ? 'rooms.noRooms' : 'rooms.loading')}</p>
                  {catalog && <Button variant="outline" size="sm" onClick={() => setEditor({ room: null })}>{t('rooms.new')}</Button>}
                  {catalog && !catalog.bots.length && <Button variant="ghost" size="sm" onClick={manageBots}>{t('rooms.manageBots')}</Button>}
                </div>
              </div>
            ) : (
              <>
                <nav ref={listPanel.panel} id="room-list-sidebar" style={listPanel.style}
                  className="rooms-list min-h-0 min-w-0 flex-col border-e border-border/60 bg-card/40" aria-label={t('rooms.list')}
                  data-room-sidebar data-collapsed={!listOpen || undefined}>
                  <FadeScroll className="h-full overscroll-contain" contentClassName="space-y-0.5 p-2">
                    {catalogError && <p role="alert" className="px-2 py-1 text-caption text-destructive">{t('rooms.catalogError')}</p>}
                    {catalog.rooms.map(room => {
                      const current = room.id === selected?.id
                      return (
                        <Button key={room.id} variant="ghost" aria-current={current ? 'page' : undefined}
                          className={cn('h-auto min-h-10 w-full min-w-0 justify-start gap-2 rounded-item px-2.5 py-2 text-left',
                            current && 'bg-accent text-accent-foreground')}
                          onClick={() => showRoom(room.id)} data-room-list-item={room.id}>
                          <Discuss className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <span className="truncate text-sm">{room.name}</span>
                        </Button>
                      )
                    })}
                  </FadeScroll>
                </nav>
                {listOpen && (
                  <PanelResizeHandle {...listPanel.handleProps} label={t('rooms.resizeList')} onToggle={() => {
                    listToggle.current?.focus({ preventScroll: true })
                    setListOpen(false)
                  }} />
                )}
                {selected && (
                  <RoomConversation key={selected.id} room={selected} models={models} draft={drafts[selected.id] ?? EMPTY_ROOM_DRAFT}
                    onDraftChange={onDraftChange} botFilter={botFilters[selected.id] ?? null} onBotFilterChange={onBotFilterChange}
                    listToggle={
                      <Tooltip content={t('rooms.toggleList')} wrapperClassName="rooms-list-toggle">
                        <Button ref={listToggle} variant="ghost" size="icon" className="size-8 text-muted-foreground"
                          aria-label={t('rooms.toggleList')} aria-expanded={listOpen} aria-controls="room-list-sidebar"
                          data-room-sidebar-toggle onClick={() => setListOpen(open => !open)}>
                          {listOpen ? <PanelLeftClose className="size-4" aria-hidden="true" /> : <PanelLeftOpen className="size-4" aria-hidden="true" />}
                        </Button>
                      </Tooltip>
                    }
                    onBack={() => setMobileDetail(false)}
                    onEdit={() => setEditor({ room: selected })} onArchive={(trigger) => { archiveTrigger.current = trigger; setArchive(selected) }} onOpenBots={manageBots}
                    onCatalogChanged={refreshAfterChange} />
                )}
              </>
            )}
          </div>
          {editor && catalog && <RoomEditor room={editor.room} bots={catalog.bots} onSaved={saveRoom}
            onOpenBots={manageBots} onClose={() => setEditor(null)} />}
          <CenterMorphModal open={archive !== null} onOpenChange={(open) => { if (!open) closeArchive() }}>
            <CenterMorphModalContent ariaLabel={t('rooms.archive')} initialFocusRef={archiveCancel}
              ariaDescribedBy="room-archive-description" showCloseButton={false} className="w-[min(23rem,calc(100vw-2rem))] p-5">
                <h2 className="text-base font-medium">{t('rooms.archive')}</h2>
                <p id="room-archive-description" className="mt-1.5 text-sm text-muted-foreground">{t('rooms.archiveConfirm', { name: archive?.name ?? '' })}</p>
                <div className="mt-5 flex justify-end gap-2">
                  <Button ref={archiveCancel} variant="outline" size="sm" onClick={closeArchive}>{t('common.cancel')}</Button>
                  <Button variant="destructive" size="sm" onClick={() => { setArchive(null); if (archive) void archiveRoom(archive) }}>
                    {t('rooms.archive')}
                  </Button>
                </div>
            </CenterMorphModalContent>
          </CenterMorphModal>
        </WorkspacePage>
      )}
    </AnimatePresence>
  )
}
