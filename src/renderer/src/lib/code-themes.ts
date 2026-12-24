import { createCssVariablesTheme } from 'shiki/core'
import { bundledThemesInfo } from 'shiki/themes'
import type { BundledTheme } from 'shiki'

export type CodeThemeMode = 'light' | 'dark'
export const DEFAULT_CODE_THEMES = { light: 'pith-light', dark: 'pith-dark' } as const
type CodeThemeId = BundledTheme | (typeof DEFAULT_CODE_THEMES)[CodeThemeMode]
export type CodeThemes = Record<CodeThemeMode, CodeThemeId>

export const CODE_THEME_OPTIONS = [
  { id: DEFAULT_CODE_THEMES.light, type: 'light', displayName: 'Pith' } as const,
  { id: DEFAULT_CODE_THEMES.dark, type: 'dark', displayName: 'Pith' } as const,
  ...bundledThemesInfo
]
const modes = new Map(CODE_THEME_OPTIONS.map(theme => [theme.id, theme.type]))

// Keep storage, cache keys and worker messages ID-only. Resolve the two Pith
// IDs in each highlighter's own realm; the palette itself lives in code.css.
const pithLight = createCssVariablesTheme({ name: DEFAULT_CODE_THEMES.light })
const pithDark = createCssVariablesTheme({ name: DEFAULT_CODE_THEMES.dark })
export function shikiTheme(id: CodeThemeId) {
  if (id === DEFAULT_CODE_THEMES.light) return pithLight
  if (id === DEFAULT_CODE_THEMES.dark) return pithDark
  return id
}

export function normalizeCodeThemes(raw: unknown, fallback: Readonly<CodeThemes> = DEFAULT_CODE_THEMES): CodeThemes {
  const input = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const next = { ...fallback }
  for (const mode of ['light', 'dark'] as const) {
    const value = input[mode]
    if (typeof value === 'string' && modes.get(value as CodeThemeId) === mode) next[mode] = value as CodeThemeId
  }
  return next
}

/** A cached/in-flight result belongs to its entire theme pair, even in light mode. */
export function codeThemeKey(themes: Readonly<CodeThemes>): string {
  return `${themes.light}\0${themes.dark}`
}

export function codeTokenCacheKey(code: string, language: string, themes: Readonly<CodeThemes>): string {
  return `${codeThemeKey(themes)}\0${language}\0${code}`
}
