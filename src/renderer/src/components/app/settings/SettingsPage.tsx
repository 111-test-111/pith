import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, PresenceContext, useReducedMotion } from 'motion/react'
import { Appearance, ArrowLeft, Brain, ChartAnalysis, Gavel, Globe, Keyboard, Mcp, Monitor, Notifications, Palette, PictureInPicture2, Providers, Puzzle, Settings2, SkillsMark, Subagent, TextAlignCenter, Tools } from '@/lib/icons'
import { Button } from '@/components/motion/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { EASE_OUT } from '@/lib/ease'
import type { MessageKey } from '@/i18n/locales/en'
import type { UiStyle } from '@/lib/ui-style'
import { useI18n } from '@/i18n'
import { GeneralSection } from './GeneralSection'
import { NotificationsSection } from './NotificationsSection'
import { PromptSection } from './PromptSection'
import { AppearanceSection } from './AppearanceSection'
import { PictureInPictureSection } from './PictureInPictureSection'
import { ShortcutsSection } from './ShortcutsSection'
import { ProvidersSection } from './ProvidersSection'
import { ToolsSection } from './ToolsSection'
import { SubagentsSection } from './SubagentsSection'
import { ExtensionsSection } from './ExtensionsSection'
import { McpSection } from './McpSection'
import { SkillsSection } from './SkillsSection'
import { BrowserSection } from './BrowserSection'
import { UsageSection } from './UsageSection'
import { JevSection } from './JevSection'
import { FadeScroll } from '../FadeScroll'
import { WindowTitlebar } from '../WindowTitlebar'
import { ResourcesSection } from './ResourcesSection'
import { SettingsHeader } from './SettingsHeader'
import { MemorySection } from './MemorySection'
import type { MemorySourceLocation } from '../../../../../shared/memory'

interface SectionProps {
  active: boolean
  selectSection: (id: string) => void
  accent: string
  onAccentChange: (accent: string) => void
  uiStyle: UiStyle
  onUiStyleChange: (style: UiStyle) => void
  onOpenMemorySource?: (source: MemorySourceLocation) => Promise<void>
}

// AnimatePresence retains the exiting page's props. A live value outside that
// boundary lets MCP cancel as soon as Settings closes, not after the animation.
const SettingsOpenContext = createContext(false)

function McpPanel({ active, selectSection }: Pick<SectionProps, 'active' | 'selectSection'>) {
  const open = useContext(SettingsOpenContext)
  return <McpSection active={open && active} onOpenProviders={() => selectSection('providers')} />
}

function MemoryPanel({ active, onOpenMemorySource }: Pick<SectionProps, 'active' | 'onOpenMemorySource'>) {
  const open = useContext(SettingsOpenContext)
  return <MemorySection active={open && active} onOpenSource={onOpenMemorySource} />
}

/**
 * Settings registry — adding a section is one entry here plus a section
 * component file; the page shell (header, vertical tabs, transition) never
 * changes. Labels resolve through i18n so the registry stores keys, not
 * strings.
 */
const SECTIONS: {
  id: string
  labelKey: MessageKey
  descriptionKey: MessageKey
  /** Optional rail tag (e.g. Beta) shown at the end of the tab row. */
  badgeKey?: MessageKey
  /** A section with sub-pages supplies its own current heading. */
  ownsHeading?: boolean
  icon: ReactNode
  render: (props: SectionProps) => ReactNode
}[] = [
  // App basics first, then app features, then the agent stack, with reports
  // and the beta surface at the end.
  {
    id: 'general',
    labelKey: 'settings.general',
    descriptionKey: 'settings.generalDesc',
    icon: <Settings2 className="size-[18px]" />,
    render: () => <GeneralSection />
  },
  {
    id: 'appearance',
    labelKey: 'settings.appearance',
    descriptionKey: 'settings.appearanceDesc',
    icon: <Appearance className="size-[18px]" />,
    render: (props) => (
      <AppearanceSection
        accent={props.accent}
        onAccentChange={props.onAccentChange}
        uiStyle={props.uiStyle}
        onUiStyleChange={props.onUiStyleChange}
      />
    )
  },
  {
    id: 'notifications',
    labelKey: 'settings.notifications',
    descriptionKey: 'settings.notificationsDesc',
    icon: <Notifications className="size-[18px]" />,
    render: () => <NotificationsSection />
  },
  {
    id: 'prompt',
    labelKey: 'settings.prompt',
    descriptionKey: 'settings.promptDesc',
    icon: <TextAlignCenter className="size-[18px]" />,
    render: () => <PromptSection />
  },
  {
    id: 'memory',
    labelKey: 'memory.settings',
    descriptionKey: 'memory.settingsHint',
    icon: <Brain className="size-[18px]" />,
    render: props => <MemoryPanel active={props.active} onOpenMemorySource={props.onOpenMemorySource} />
  },
  {
    id: 'shortcuts',
    labelKey: 'shortcuts.title',
    descriptionKey: 'shortcuts.description',
    icon: <Keyboard className="size-[18px]" />,
    render: () => <ShortcutsSection />
  },
  {
    id: 'browser',
    labelKey: 'settings.browserTitle',
    descriptionKey: 'settings.browserDesc',
    icon: <Globe className="size-[18px]" />,
    render: () => <BrowserSection />
  },
  {
    id: 'picture-in-picture',
    labelKey: 'settings.pictureInPicture',
    descriptionKey: 'settings.pictureInPictureDesc',
    icon: <PictureInPicture2 className="size-[18px]" />,
    render: () => <PictureInPictureSection />
  },
  {
    id: 'providers',
    ownsHeading: true,
    labelKey: 'settings.providers',
    descriptionKey: 'settings.providersDesc',
    icon: <Providers className="size-[18px]" />,
    render: () => <ProvidersSection />
  },
  {
    id: 'tools',
    labelKey: 'settings.tools',
    descriptionKey: 'settings.toolsDesc',
    icon: <Tools className="size-[18px]" />,
    render: () => <ToolsSection />
  },
  {
    id: 'subagents',
    labelKey: 'subagent.settingsTitle',
    descriptionKey: 'subagent.settingsDesc',
    icon: <Subagent className="size-[18px]" />,
    render: () => <SubagentsSection />
  },
  {
    id: 'extensions',
    labelKey: 'settings.extensions',
    descriptionKey: 'settings.extensionsDesc',
    icon: <Puzzle className="size-[18px]" />,
    render: () => <ExtensionsSection />
  },
  {
    id: 'mcp',
    labelKey: 'settings.mcp',
    descriptionKey: 'settings.mcpDesc',
    ownsHeading: true,
    icon: <Mcp className="size-[18px]" />,
    render: ({ active, selectSection }) => <McpPanel active={active} selectSection={selectSection} />
  },
  {
    id: 'skills',
    labelKey: 'settings.skills',
    descriptionKey: 'settings.skillsDesc',
    icon: <SkillsMark className="size-[18px]" />,
    render: () => <SkillsSection />
  },
  {
    id: 'usage',
    labelKey: 'settings.usage',
    descriptionKey: 'settings.usageDesc',
    icon: <ChartAnalysis className="size-[18px]" />,
    render: () => <UsageSection />
  },
  {
    id: 'resources',
    labelKey: 'resources.title',
    descriptionKey: 'resources.description',
    icon: <Monitor className="size-[18px]" />,
    render: (props) => <ResourcesSection active={props.active} />
  },
  {
    id: 'jev',
    labelKey: 'jev.title',
    descriptionKey: 'jev.description',
    badgeKey: 'settings.beta',
    icon: <Gavel className="size-[18px]" />,
    render: () => <JevSection />
  }
]

interface SettingsPageProps extends Omit<SectionProps, 'active' | 'selectSection'> {
  open: boolean
  onBack: () => void
  requestedSection?: string | null
}

/**
 * Full-page Settings — back button top-left, beUI Tabs turned into a vertical
 * rail (the pill indicator glides between sections). Rendered above the
 * workspace instead of unmounting it, so composer drafts and scroll positions
 * survive the round-trip; content stays opaque below the shared glass title row.
 */
export function SettingsPage({ open, onBack, requestedSection, ...sectionProps }: SettingsPageProps) {
  const { t } = useI18n()
  const [section, setSection] = useState(SECTIONS[0].id)
  // Sections mount lazily: a panel's content renders on first activation and
  // stays mounted afterwards (its scroll position survives switching). The
  // vendored TabsContent keeps inactive panels in the DOM but `hidden` —
  // rendering all eight sections the moment Settings opens mounts ~2.4k nodes
  // and fires every section's IPC reads (usage aggregation, catalog,
  // providers…) in the same frame the entry animation starts, which lands the
  // responses mid-animation as a second stutter. Opening Settings now mounts
  // only the first section; each other section loads when the user first
  // visits it.
  const [mounted, setMounted] = useState<ReadonlySet<string>>(() => new Set([SECTIONS[0].id]))
  const reduce = useReducedMotion()

  const selectSection = (id: string) => {
    setSection(id)
    setMounted((previous) => (previous.has(id) ? previous : new Set(previous).add(id)))
  }
  useEffect(() => {
    if (open && requestedSection && SECTIONS.some(entry => entry.id === requestedSection)) selectSection(requestedSection)
  }, [open, requestedSection])

  return (
    <SettingsOpenContext.Provider value={open}>
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          initial={{ opacity: 0, x: reduce ? 0 : 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: reduce ? 0 : 24 }}
          transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT }}
          className="window-page absolute inset-0 z-40 flex flex-col"
          // A full-page surface: the shortcut dispatcher's layer. Only its
          // own ⌘, toggle passes through to close it.
          data-shortcut-layer
          data-shortcut-passthrough="openSettings"
        >
          {/* The page owns its exit. Hidden retained sections and persistent
              overlay owners must not extend the page's presence lifetime. */}
          <PresenceContext.Provider value={null}>
          <WindowTitlebar className="gap-1.5 border-b border-border/50">
            <Button variant="ghost" size="icon" aria-label={t('settings.back')} onClick={onBack}>
              <ArrowLeft className="size-4" />
            </Button>
            <h1 className="px-1 text-sm font-semibold text-foreground">{t('settings.title')}</h1>
          </WindowTitlebar>

          <Tabs
            value={section}
            onValueChange={selectSection}
            variant="pill"
            className="flex min-h-0 flex-1"
          >
            <div className="my-4 ml-4 mr-2 flex w-60 shrink-0 flex-col rounded-card bg-card">
              <FadeScroll className="min-h-0 overscroll-contain" contentClassName="p-1.5">
                <TabsList className="flex flex-col items-stretch bg-transparent p-0">
                  {SECTIONS.map((entry) => (
                    <TabsTrigger
                      key={entry.id}
                      value={entry.id}
                      className="group w-full justify-start gap-2.5 rounded-control px-3.5 py-2.5 focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      {entry.icon}
                      {t(entry.labelKey)}
                      {entry.badgeKey ? (
                        // Keep the tag readable on the selected tab's theme tint.
                        <span
                          data-tab-badge
                          className="ml-auto shrink-0 rounded-control bg-muted px-1.5 py-px text-micro font-medium leading-3.5 text-muted-foreground group-aria-selected:bg-muted-foreground/10 group-aria-selected:text-foreground"
                        >
                          {t(entry.badgeKey)}
                        </span>
                      ) : null}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </FadeScroll>
            </div>
            {SECTIONS.map((entry) => (
              // `min-w-0`: the panel is a flex item, so its automatic minimum is
              // the content's min-content width — the `max-w-5xl` column plus its
              // gutters (~1072px). Below that the panel used to keep its width and
              // spill past the window instead of reflowing, which cut the usage
              // cards and the heat calendar off at the right edge. Zeroing the
              // minimum lets every section follow the window down to its floor.
              <TabsContent key={entry.id} value={entry.id} className="mt-0 min-h-0 min-w-0 flex-1">
                <div data-settings-scrollport className="h-full overflow-y-auto overscroll-contain px-6 py-7 md:px-10">
                  <div className="mx-auto w-full max-w-5xl">
                    {!entry.ownsHeading ? <SettingsHeader title={t(entry.labelKey)} description={t(entry.descriptionKey)} /> : null}
                    <div className={entry.ownsHeading ? undefined : 'mt-6'}>
                      {mounted.has(entry.id) ? entry.render({ ...sectionProps, active: open && section === entry.id, selectSection }) : null}
                    </div>
                  </div>
                </div>
              </TabsContent>
            ))}
          </Tabs>
          </PresenceContext.Provider>
        </motion.div>
      ) : null}
    </AnimatePresence>
    </SettingsOpenContext.Provider>
  )
}
