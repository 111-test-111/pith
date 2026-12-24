import { useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { RadioGroup, RadioGroupItem } from '@/components/motion/radio'
import { Input } from '@/components/motion/input'
import { Checkbox } from '@/components/motion/checkbox'
import { Tooltip } from '@/components/motion/tooltip'
import { useFontSettings } from '@/lib/fonts'
import { useSidebarTint } from '@/lib/sidebar-tint'
import { setCornerStyle, useCornerStyle } from '@/lib/corner-style'
import { setReduceMotion, useReduceMotion } from '@/lib/reduce-motion'
import { setCompactTools, useCompactTools } from '@/lib/compact-tools'
import { useShowFileChanges } from '@/lib/show-file-changes'
import { useShowReasoning } from '@/lib/show-reasoning'
import { useShowTurnNavigation } from '@/lib/show-turn-navigation'
import { useSpinnerVerbs } from '@/lib/spinner-verbs'
import { useToolGrouping } from '@/lib/tool-grouping'
import { setDefaultDiffLayout, setDiffStyle, useDefaultDiffLayout, useDiffStyle } from '@/lib/diff-style'
import { setMermaidDefaultView, useMermaidDefaultView } from '@/lib/mermaid-default-view'
import { useI18n, LOCALE_NAMES, type Locale } from '@/i18n'
import { ACCENT_PRESETS } from '@/lib/accent'
import { SettingsGroup, SettingsRow } from './SettingsRow'
import { FontSizesGroup } from './FontSizesGroup'
import { CodeThemesGroup } from './CodeThemesGroup'

/** Free-text family field, shared by the three typefaces; empty leaves the app
 * on its default (the sans-serif tail for the interface, the platform mono for
 * code, the bundled TeX Gyre DejaVu Math for formulas). The field previews the
 * family it edits — `--app-font-ui`/`--app-font-mono`/`--app-font-math` carry
 * the typed name first, so `font-sans`/`font-mono`/`font-math` here renders
 * the typed value as it is typed — while the monospace and math fields pin
 * their placeholders back to interface text (a normal UI string, not a font
 * sample). */
function FontPicker({
  label,
  description,
  placeholder,
  value,
  inputClassName,
  onChange
}: {
  label: string
  description: string
  placeholder: string
  value: string
  inputClassName: string
  onChange: (family: string) => void
}) {
  return (
    <SettingsRow label={label} description={description}>
      <Input
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        aria-label={label}
        spellCheck={false}
        autoComplete="off"
        classNames={{
          root: 'w-56',
          input: inputClassName
        }}
      />
    </SettingsRow>
  )
}

/** Language, theme, accent, fonts and transcript display — how the app looks. */
export function AppearanceSection({
  accent,
  onAccentChange
}: {
  accent: string
  onAccentChange: (accent: string) => void
}) {
  const { t, locale, setLocale } = useI18n()
  const { theme, setTheme } = useTheme()
  const cornerStyle = useCornerStyle()
  const [fonts, setFonts] = useFontSettings()
  const [sidebarTint, setSidebarTint] = useSidebarTint()
  const reduceMotion = useReduceMotion()
  const compactTools = useCompactTools()
  const diffLayout = useDefaultDiffLayout()
  const diffStyle = useDiffStyle()
  const mermaidDefaultView = useMermaidDefaultView()
  // Transcript display preferences, shared with the message rows.
  const [showReasoning, setShowReasoning] = useShowReasoning()
  const [showFileChanges, setShowFileChanges] = useShowFileChanges()
  const [showTurnNavigation, setShowTurnNavigation] = useShowTurnNavigation()
  const [toolGrouping, setToolGrouping] = useToolGrouping()
  const [spinnerVerbs, setSpinnerVerbs] = useSpinnerVerbs()
  const [mounted, setMounted] = useState(false)

  // next-themes resolves the stored theme after mount; render the neutral
  // value first to avoid a flash of the wrong selection.
  useEffect(() => setMounted(true), [])

  return (
    <div className="space-y-10">
      <SettingsGroup title={t('settings.languageThemeGroup')}>
        <SettingsRow label={t('settings.language')} description={t('settings.languageDesc')}>
          <RadioGroup
            orientation="horizontal"
            value={locale}
            onValueChange={(next) => setLocale(next as Locale)}
            className="gap-6"
          >
            {(Object.keys(LOCALE_NAMES) as Locale[]).map((id) => (
              <RadioGroupItem key={id} value={id} label={LOCALE_NAMES[id]} />
            ))}
          </RadioGroup>
        </SettingsRow>
        <SettingsRow label={t('settings.theme')}>
          <RadioGroup
            orientation="horizontal"
            value={mounted ? (theme ?? 'system') : 'system'}
            onValueChange={setTheme}
            className="gap-6"
          >
            <RadioGroupItem value="light" label={t('settings.light')} />
            <RadioGroupItem value="dark" label={t('settings.dark')} />
            <RadioGroupItem value="system" label={t('settings.system')} />
          </RadioGroup>
        </SettingsRow>
        <SettingsRow label={t('settings.cornerStyle')}>
          <RadioGroup
            orientation="horizontal"
            aria-label={t('settings.cornerStyle')}
            value={cornerStyle}
            onValueChange={setCornerStyle}
            className="gap-6"
          >
            <RadioGroupItem value="squircle" label={t('settings.cornerStyleSquircle')} />
            <RadioGroupItem value="round" label={t('settings.cornerStyleRound')} />
          </RadioGroup>
        </SettingsRow>
      </SettingsGroup>

      <CodeThemesGroup />

      <SettingsGroup title={t('settings.fonts')} description={t('settings.fontsDesc')}>
        <FontPicker
          label={t('settings.uiFont')}
          description={t('settings.uiFontDesc')}
          placeholder={t('settings.fontDefault')}
          value={fonts.ui}
          inputClassName="font-sans"
          onChange={(ui) => setFonts({ ui })}
        />
        <FontPicker
          label={t('settings.monoFont')}
          description={t('settings.monoFontDesc')}
          placeholder={t('settings.fontDefault')}
          value={fonts.mono}
          inputClassName="font-mono placeholder:font-sans"
          onChange={(mono) => setFonts({ mono })}
        />
        <FontPicker
          label={t('settings.mathFont')}
          description={t('settings.mathFontDesc')}
          placeholder={t('settings.fontDefault')}
          value={fonts.math}
          inputClassName="font-math placeholder:font-sans"
          onChange={(math) => setFonts({ math })}
        />
        {/* Base sizes sit beside the families they scale. */}
        <FontSizesGroup />
      </SettingsGroup>

      <SettingsGroup title={t('settings.accent')} description={t('settings.accentDesc')}>
        <div className="py-4">
          <div className="flex flex-wrap gap-2.5">
            {ACCENT_PRESETS.map((id) => (
              <Tooltip key={id} content={t('settings.accentAria', { id })}>
                <button
                  type="button"
                  data-accent={id}
                  aria-label={t('settings.accentAria', { id })}
                  aria-pressed={accent === id}
                  onClick={() => onAccentChange(id)}
                  className="grid size-6 place-items-center rounded-capsule bg-(--accent-swatch) outline-offset-2 focus-visible:outline-2 focus-visible:outline-foreground"
                >
                  {accent === id ? <span className="size-2 rounded-full bg-on-action" /> : null}
                </button>
              </Tooltip>
            ))}
          </div>
        </div>
      </SettingsGroup>

      <SettingsGroup title={t('settings.interfaceGroup')}>
        <SettingsRow label={t('settings.diffLayout')} description={t('settings.diffLayoutDesc')}>
          <RadioGroup orientation="horizontal" aria-label={t('settings.diffLayout')} value={diffLayout} onValueChange={setDefaultDiffLayout} className="gap-6">
            <RadioGroupItem value="stacked" label={t('settings.diffLayoutStacked')} />
            <RadioGroupItem value="side-by-side" label={t('settings.diffLayoutSideBySide')} />
          </RadioGroup>
        </SettingsRow>
        <SettingsRow label={t('settings.diffStyle')} description={t('settings.diffStyleDesc')}>
          <RadioGroup orientation="horizontal" value={diffStyle} onValueChange={setDiffStyle} className="gap-6">
            <RadioGroupItem value="detailed" label={t('settings.diffStyleDetailed')} />
            <RadioGroupItem value="simple" label={t('settings.diffStyleSimple')} />
          </RadioGroup>
        </SettingsRow>
        <SettingsRow
          label={t('settings.mermaidDefaultView')}
          description={t('settings.mermaidDefaultViewDesc')}
        >
          <RadioGroup
            orientation="horizontal"
            aria-label={t('settings.mermaidDefaultView')}
            value={mermaidDefaultView}
            onValueChange={setMermaidDefaultView}
            className="gap-6"
          >
            <RadioGroupItem value="preview" label={t('mermaid.preview')} />
            <RadioGroupItem value="source" label={t('mermaid.source')} />
          </RadioGroup>
        </SettingsRow>
        <SettingsRow
          label={t('settings.sidebarTint')}
          description={t('settings.sidebarTintDesc')}
        >
          <Checkbox
            mark="square"
            checked={sidebarTint}
            onCheckedChange={setSidebarTint}
            aria-label={t('settings.sidebarTint')}
          />
        </SettingsRow>
        <SettingsRow
          label={t('settings.reduceMotion')}
          description={t('settings.reduceMotionDesc')}
        >
          <Checkbox
            mark="square"
            checked={reduceMotion}
            onCheckedChange={setReduceMotion}
            aria-label={t('settings.reduceMotion')}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={t('settings.transcript')}>
        <SettingsRow
          label={t('settings.showTurnNavigation')}
          description={t('settings.showTurnNavigationDesc')}
        >
          <Checkbox
            mark="square"
            checked={showTurnNavigation}
            onCheckedChange={setShowTurnNavigation}
            aria-label={t('settings.showTurnNavigation')}
          />
        </SettingsRow>
        <SettingsRow
          label={t('settings.showReasoning')}
          description={t('settings.showReasoningDesc')}
        >
          <Checkbox
            mark="square"
            checked={showReasoning}
            onCheckedChange={setShowReasoning}
            aria-label={t('settings.showReasoning')}
          />
        </SettingsRow>
        <SettingsRow
          label={t('settings.showFileChanges')}
          description={t('settings.showFileChangesDesc')}
        >
          <Checkbox
            mark="square"
            checked={showFileChanges}
            onCheckedChange={setShowFileChanges}
            aria-label={t('settings.showFileChanges')}
          />
        </SettingsRow>
        <SettingsRow
          label={t('settings.toolGrouping')}
          description={t('settings.toolGroupingDesc')}
        >
          <Checkbox
            mark="square"
            checked={toolGrouping}
            onCheckedChange={setToolGrouping}
            aria-label={t('settings.toolGrouping')}
          />
        </SettingsRow>
        <SettingsRow
          label={t('settings.spinnerVerbs')}
          description={t('settings.spinnerVerbsDesc')}
        >
          <Checkbox
            mark="square"
            checked={spinnerVerbs}
            onCheckedChange={setSpinnerVerbs}
            aria-label={t('settings.spinnerVerbs')}
          />
        </SettingsRow>
        <SettingsRow
          label={t('settings.compactTools')}
          description={t('settings.compactToolsDesc')}
        >
          <Checkbox
            mark="square"
            checked={compactTools}
            onCheckedChange={setCompactTools}
            aria-label={t('settings.compactTools')}
          />
        </SettingsRow>
      </SettingsGroup>
    </div>
  )
}
