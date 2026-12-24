import dshMap from './dsh-file-icons.map.json'
import materialCodeMap from './material-file-icons.map.json'
import pithMap from './pith-file-icons.map.json'
import pierreMap from './pierre-file-icons.map.json'
import pierreExtensions from './pierre-file-icons.extensions.json'
import tablerTheme from './tabler-file-icons.map.json'
import unfancyMap from './unfancy-file-icons.map.json'
import untitledMap from './untitled-ui-file-icons.map.json'
import { basename } from './format'
import { fileIconPack } from './icon-family'

type IconRules = {
  names: Record<string, string>
  prefixes?: Record<string, string>
  globs?: { n: string[]; e: string[]; i: string }[]
  extensions: Record<string, string>
}
type IconMap = IconRules & { source: string; default: string }

function prepareMap<T extends IconRules>(icons: T) {
  const globsByName = new Map<string, { extensions: Set<string>; icon: string }[]>()
  for (const glob of icons.globs ?? []) {
    for (const name of glob.n) {
      const entries = globsByName.get(name)
      const entry = { extensions: new Set(glob.e), icon: glob.i }
      if (entries) entries.push(entry)
      else globsByName.set(name, [entry])
    }
  }
  return { icons, globsByName, prefixes: Object.entries(icons.prefixes ?? {}) }
}

function appFormatExtensions(artwork: ReadonlyMap<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(pierreExtensions.extensions).flatMap(([extension, format]) => {
    const icon = artwork.get(format)
    return icon ? [[extension, icon]] : []
  }))
}

const tablerIcons: Record<string, {
  color: string
  categories?: string[]
  appFormat?: string
  names?: string[]
  extensions?: string[]
}> = tablerTheme.icons

function tablerAssociations(): IconMap {
  const inherited = new Map<string, string>()
  const appFormats = new Map<string, string>()
  const names = new Map<string, string>()
  const extensions = new Map<string, string>()
  for (const [icon, rules] of Object.entries(tablerIcons)) {
    for (const category of rules.categories ?? []) inherited.set(category, icon)
    if (rules.appFormat) appFormats.set(rules.appFormat, icon)
    for (const name of rules.names ?? []) names.set(name, icon)
    for (const extension of rules.extensions ?? []) extensions.set(extension, icon)
  }
  const remap = (associations: Record<string, string>) => Object.fromEntries(Object.entries(associations).map(
    ([key, category]) => [key, inherited.get(category) ?? tablerTheme.default]
  ))
  return {
    source: tablerTheme.source,
    default: tablerTheme.default,
    names: { ...remap(unfancyMap.names), ...Object.fromEntries(names) },
    extensions: {
      ...remap(unfancyMap.extensions),
      ...appFormatExtensions(appFormats),
      ...Object.fromEntries(extensions)
    }
  }
}

// Reuse the long tail of developer filenames without mixing artwork families.
// Merge before matching so exact names and compound suffixes keep their priority.
function pithAssociations(): IconMap {
  const drawings = new Set([...Object.values(pithMap.names), ...Object.values(pithMap.extensions)])
  const aliases = new Map(Object.entries(pithMap.categories))
  function inherit(rules: Record<string, string>, fallback: string) {
    return Object.fromEntries(Object.entries(rules).map(([key, category]) => {
      if (category === 'docker' && key.startsWith('docker-compose.')) return [key, 'compose']
      return [key, aliases.get(category) ?? (drawings.has(category) ? category : fallback)]
    }))
  }
  return {
    source: pithMap.source,
    default: pithMap.default,
    names: { ...inherit(materialCodeMap.names, 'ini'), ...pithMap.names },
    extensions: { ...inherit(materialCodeMap.extensions, 'code'), ...pithMap.extensions }
  }
}

const isMinimal = fileIconPack === 'minimal' || fileIconPack === 'minimal-contour' || fileIconPack === 'minimal-dsh'
const activeFamily = fileIconPack === 'unfancy' ? 'unfancy-lucide'
  : isMinimal || fileIconPack === 'dsh' || fileIconPack === 'pierre' || fileIconPack === 'tabler' || fileIconPack === 'untitled-ui'
    ? fileIconPack : 'pith'

function associations() {
  if (activeFamily === 'dsh') return dshMap
  if (activeFamily === 'pith' || isMinimal) return pithAssociations()
  if (activeFamily === 'pierre') {
    return { ...pierreMap, extensions: { ...pierreMap.extensions, ...pierreExtensions.extensions } }
  }
  if (activeFamily === 'unfancy-lucide') {
    const categories = new Map([
      ['pith-pdf', 'pdf'], ['pith-document', 'doc'], ['pith-spreadsheet', 'sheet'],
      ['pith-presentation', 'doc'], ['pith-audio', 'media'], ['pith-video', 'media']
    ])
    return { ...unfancyMap, extensions: { ...appFormatExtensions(categories), ...unfancyMap.extensions } }
  }
  if (activeFamily === 'tabler') return tablerAssociations()
  return untitledMap
}

const activeMap = prepareMap(associations())
const codeMap = prepareMap(materialCodeMap)

/**
 * The most specific match wins: an exact file name, then a known name pattern,
 * then the longest extension (`tar.gz` before `gz`).
 */
function matchIcon(name: string, { icons, globsByName, prefixes }: ReturnType<typeof prepareMap>): string | undefined {
  const named = Object.hasOwn(icons.names, name) ? icons.names[name] : undefined
  if (named) return named
  for (const [prefix, icon] of prefixes) {
    if (name.startsWith(prefix)) return icon
  }

  const parts = name.split('.')
  if (parts.length > 1) {
    const base = parts.slice(0, -1).join('.')
    const extension = parts[parts.length - 1]
    for (const glob of globsByName.get(base) ?? []) {
      if (glob.extensions.has(extension)) return glob.icon
    }
    for (let index = 1; index < parts.length; index++) {
      const candidate = parts.slice(index).join('.')
      const found = Object.hasOwn(icons.extensions, candidate) ? icons.extensions[candidate] : undefined
      if (found) return found
    }
  }
  return undefined
}

// DSH distinguishes Flutter only when the caller already has a project snapshot.
export type FileIconContext = { files: Readonly<Record<string, string | undefined>> }

function resolveIcon(path: string, context?: FileIconContext) {
  const name = basename(path).toLowerCase()
  const code = activeFamily === 'untitled-ui' ? matchIcon(name, codeMap) : undefined
  if (code) return { family: 'material-file-icons', name: code } as const
  const icon = matchIcon(name, activeMap) ?? activeMap.icons.default
  if (activeFamily === 'dsh' && icon === 'dart' && context) {
    const pubspec = Object.entries(context.files).find(([key]) => basename(key).toLowerCase() === 'pubspec.yaml')?.[1]
    if (pubspec?.includes('flutter:')) return { family: activeFamily, name: 'flutter' }
  }
  return { family: activeFamily, name: icon }
}

export function fileIconName(path: string, context?: FileIconContext): string {
  return resolveIcon(path, context).name
}

/** Relative on purpose: the packaged renderer is loaded from `file://`, where
 * an absolute path would resolve against the filesystem root instead of the app. */
export function fileIconArtwork(path: string, context?: FileIconContext) {
  const { family, name } = resolveIcon(path, context)
  return { family, src: `./file-icons/${family}/${name}.svg` }
}
