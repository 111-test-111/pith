import { randomUUID } from 'node:crypto'
import { chmodSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { lockSync } from 'proper-lockfile'
import { canonicalPiModelSpec, legacyAzureProvider } from '../../shared/pi-provider'

type Document = Record<string, unknown>
const record = (value: unknown): value is Document => !!value && typeof value === 'object' && !Array.isArray(value)

function renameAzure(map: Document): void {
  if (!Object.hasOwn(map, legacyAzureProvider)) return
  if (!Object.hasOwn(map, 'azure')) map.azure = map[legacyAzureProvider]
  delete map[legacyAzureProvider]
}

function migrateSettings(settings: Document): void {
  if (settings.defaultProvider === legacyAzureProvider) settings.defaultProvider = 'azure'
  if (Array.isArray(settings.enabledModels)) settings.enabledModels = settings.enabledModels.map(
    item => typeof item === 'string' ? canonicalPiModelSpec(item) : item)
  if (record(settings.modelThinkingLevels)) {
    const levels = settings.modelThinkingLevels
    for (const key of Object.keys(levels)) {
      const next = canonicalPiModelSpec(key)
      if (next === key) continue
      if (!Object.hasOwn(levels, next)) levels[next] = levels[key]
      delete levels[key]
    }
  }
}

function migrateModels(config: Document): void {
  const providers = config.providers
  if (!record(providers)) return
  const previous = providers[legacyAzureProvider], current = providers.azure
  if (record(previous) && record(current)) {
    const merged = { ...previous, ...current }
    if (record(previous.modelOverrides) && record(current.modelOverrides))
      merged.modelOverrides = { ...previous.modelOverrides, ...current.modelOverrides }
    if (Array.isArray(previous.models) && Array.isArray(current.models)) {
      const ids = new Set(current.models.filter(record).map(model => model.id))
      merged.models = [...current.models, ...previous.models.filter(model => record(model) && !ids.has(model.id))]
    }
    providers.azure = merged
  }
  renameAzure(providers)
  const kimi = providers['kimi-coding']
  if (!record(kimi) || typeof kimi.baseUrl !== 'string' || (kimi.api && kimi.api !== 'openai-completions')) return
  if (!URL.canParse(kimi.baseUrl)) return
  const url = new URL(kimi.baseUrl)
  if (!['http:', 'https:'].includes(url.protocol) || /\/v\d+\/?$/.test(url.pathname)) return
  url.pathname = url.pathname.replace(/\/+$/, '') + '/v1'
  kimi.baseUrl = url.href
}

/** Only replace valid documents that need migration. Read again under the same
 * path lock used by Pi. Resolve symlinks so shared profiles retain their links. */
function migrateFile(path: string, update: (value: Document) => void): boolean {
  function transform(source: string): string | undefined {
    let value: unknown
    try { value = JSON.parse(source.replace(/^\uFEFF/, '')) } catch { return }
    if (!record(value)) return
    const before = JSON.stringify(value)
    update(value)
    if (JSON.stringify(value) !== before) return JSON.stringify(value, null, 2) + '\n'
  }
  let target: string
  try { target = realpathSync(path) } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
  if (!transform(readFileSync(target, 'utf8'))) return false
  const name = basename(path)
  const isSettings = name === 'settings.json'
  // Pi settings lock their logical path. Credentials lock the real path so
  // separate symlinks to the same profile coordinate with CLI refreshes.
  const release = lockSync(isSettings ? path : target, { realpath: !isSettings })
  try {
    const next = transform(readFileSync(target, 'utf8'))
    if (!next) return false
    const temporary = target + '.tmp-' + randomUUID()
    try {
      const mode = name === 'auth.json' ? 0o600 : statSync(target).mode & 0o777
      writeFileSync(temporary, next, { flag: 'wx', mode: 0o600, flush: true })
      chmodSync(temporary, mode)
      renameSync(temporary, target)
    } finally { rmSync(temporary, { force: true }) }
    return true
  } finally { release() }
}

export function migratePiProfile(agentDir: string): void {
  migrateFile(join(agentDir, 'auth.json'), renameAzure)
  migrateFile(join(agentDir, 'models.json'), migrateModels)
  migrateFile(join(agentDir, 'settings.json'), migrateSettings)
}

export function migrateTrustedProjectSettings(cwd: string): boolean {
  return migrateFile(join(cwd, '.pi', 'settings.json'), migrateSettings)
}
