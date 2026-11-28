import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type {
  McpConfigFileDTO,
  McpConfigIssueDTO,
  McpConfigWriteBase,
  McpRuntimeStatus,
  McpServerDTO,
  McpServerDetailDTO,
  McpToolDTO
} from '../../shared/types'

import { MCP_SERVER_NAME, isMcpOverride, isSecureMcpUrl, collidingMcpServerNames, mcpServerIssues, mcpServerKey, normalizeMcpExposure, parseMcpConfigJson, type McpServerEntry, type McpConfigDocument } from '../../shared/mcp'
export { parseMcpConfigJson }
export type { McpServerEntry, McpConfigDocument } from '../../shared/mcp'

/** Configuration files consumed by Pi's built-in MCP extension. */
export const MAX_MCP_CONFIG_LENGTH = 200_000
const PROJECT_CONFIG_NAME = join('.pi', 'mcp.json')
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function serializeMcpConfig(config: McpConfigDocument): string {
  return `${JSON.stringify(config, null, 2)}\n`
}

function configPath(scope: 'global' | 'project', cwd: string | null, agentDir: string): string | null {
  if (scope === 'global') return join(agentDir, 'mcp.json')
  return cwd ? join(cwd, PROJECT_CONFIG_NAME) : null
}

export function readMcpConfigFile(
  scope: 'global' | 'project',
  cwd: string | null,
  agentDir: string
): McpConfigFileDTO | null {
  const path = configPath(scope, cwd, agentDir)
  if (!path) return null
  try {
    const content = readFileSync(path, 'utf8')
    const parsed = parseMcpConfigJson(content)
    return { path, exists: true, content, parseError: parsed.ok ? null : parsed.error }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { path, exists: false, content: '', parseError: null }
    }
    return { path, exists: true, content: '', parseError: error instanceof Error ? error.message : String(error) }
  }
}

/** Translate config problems into data so the renderer can localize them. */
function documentIssues(config: McpConfigDocument, scope: 'global' | 'project', global?: McpConfigDocument): McpConfigIssueDTO[] {
  const issues: McpConfigIssueDTO[] = []
  if (config['mcp-servers'] !== undefined) issues.push({ scope, code: 'legacyAlias', field: 'mcp-servers' })
  if (config.autoEnableCodemode !== undefined && typeof config.autoEnableCodemode !== 'boolean') {
    issues.push({ scope, code: 'invalidField', field: 'autoEnableCodemode' })
  }
  for (const field of Object.keys(config)) {
    if (field !== 'mcpServers' && field !== 'autoEnableCodemode' && field !== 'mcp-servers') {
      issues.push({ scope, code: 'legacyField', field })
    }
  }
  for (const [name, value] of Object.entries(config.mcpServers)) {
    if (scope === 'project' && isRecord(value) && isMcpOverride(value) && !Object.hasOwn(global?.mcpServers ?? {}, name))
      issues.push({ scope, name, code: 'invalidServer' })
    issues.push(...mcpServerIssues(name, value, scope).map(issue => ({ ...issue, scope, name })))
  }
  for (const name of collidingMcpServerNames(Object.keys(config.mcpServers))) {
    issues.push({ scope, code: 'invalidField', name, field: 'name' })
  }
  return issues
}

export function readMcpConfigIssues(cwd: string | null, agentDir: string, projectTrusted: boolean): McpConfigIssueDTO[] {
  const issues: McpConfigIssueDTO[] = []
  if (cwd && existsSync(join(cwd, '.mcp.json'))) issues.push({ scope: 'project', code: 'legacyProjectPath' })
  if (existsSync(join(agentDir, 'mcp-adapter.json'))) issues.push({ scope: 'global', code: 'adapterConfigPath' })
  if (cwd && existsSync(join(cwd, '.pi', 'mcp-adapter.json'))) issues.push({ scope: 'project', code: 'adapterConfigPath' })
  let global: McpConfigDocument | undefined
  for (const scope of ['global', 'project'] as const) {
    const file = readMcpConfigFile(scope, cwd, agentDir)
    if (!file || !file.exists) continue
    if (scope === 'project' && !projectTrusted) {
      issues.push({ scope, code: 'untrustedProject' })
      continue
    }
    const parsed = parseMcpConfigJson(file.content)
    if (!parsed.ok) {
      issues.push({ scope, code: 'invalidJson', detail: parsed.error })
      continue
    }
    if (scope === 'global') global = parsed.config
    issues.push(...documentIssues(parsed.config, scope, global))
  }
  const roster = buildMcpRoster({ cwd, agentDir, projectTrusted })
  for (const name of collidingMcpServerNames(roster.map(row => row.name))) {
    const row = roster.find(row => row.name === name)!
    if (!issues.some(issue => issue.name === name && issue.field === 'name')) {
      issues.push({ scope: row.scope as 'global' | 'project', code: 'invalidField', name, field: 'name' })
    }
  }
  return issues
}

interface McpWriteOptions {
  cwd: string | null
  agentDir: string
  projectTrusted?: boolean
}

function validateForWrite(config: McpConfigDocument, scope: 'global' | 'project', options: McpWriteOptions): void {
  const other = scope === 'project' || options.projectTrusted
    ? readMcpConfigFile(scope === 'global' ? 'project' : 'global', options.cwd, options.agentDir) : null
  const parsed = other && !other.parseError ? parseMcpConfigJson(other.content) : null
  const counterpart = parsed?.ok ? parsed.config : undefined
  const issue = documentIssues(config, scope, scope === 'project' ? counterpart : undefined)[0]
  if (issue) {
    const target = issue.name ? `server "${issue.name}"` : 'config'
    throw new Error(`Invalid native MCP ${target}: ${issue.field ?? issue.code}`)
  }
  // Same-name project overrides are valid; different names sharing a namespace
  // are rejected by Pi even when they come from two different files.
  if (scope === 'project' || options.projectTrusted) {
    const names = new Set([...Object.keys(config.mcpServers), ...Object.keys(counterpart?.mcpServers ?? {})])
    const collision = collidingMcpServerNames(names)[0]
    if (collision) throw new Error(`Invalid native MCP server "${collision}": name conflicts with another server namespace`)
  }
}

function writeConfigDocument(path: string, config: McpConfigDocument, options: McpWriteOptions): void {
  validateForWrite(config, path === join(options.agentDir, 'mcp.json') ? 'global' : 'project', options)
  const text = serializeMcpConfig(config)
  if (text.length > MAX_MCP_CONFIG_LENGTH) throw new Error(`MCP config must be at most ${MAX_MCP_CONFIG_LENGTH} characters`)
  atomicWriteConfigText(path, text)
}

/** One-use temp path prevents concurrent settings writes from colliding. */
function atomicWriteConfigText(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp-${process.pid}-${randomUUID()}`
  try {
    writeFileSync(tmp, text, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    renameSync(tmp, path)
  } catch (error) {
    try { unlinkSync(tmp) } catch { /* temp may not have been created */ }
    throw error
  }
}

export function writeMcpConfigFile(
  scope: 'global' | 'project',
  content: string,
  cwd: string | null,
  agentDir: string,
  projectTrusted = false,
  base?: McpConfigWriteBase
): McpConfigFileDTO | null {
  const path = configPath(scope, cwd, agentDir)
  if (base) {
    if (base.path !== path) throw new Error('The MCP configuration path changed while editing')
    const current = readMcpConfigFile(scope, cwd, agentDir)
    if (!current || current.content !== base.content || (!current.content && current.parseError)) {
      throw new Error('The MCP configuration changed while editing')
    }
  }
  if (!path) return null
  if (content.length > MAX_MCP_CONFIG_LENGTH) throw new Error(`MCP config must be at most ${MAX_MCP_CONFIG_LENGTH} characters`)
  const parsed = parseMcpConfigJson(content)
  if (!parsed.ok) throw new Error(`Invalid MCP config: ${parsed.error}`)
  validateForWrite(parsed.config, scope, { cwd, agentDir, projectTrusted })
  const text = content.trim() ? (content.endsWith('\n') ? content : `${content}\n`) : serializeMcpConfig({ mcpServers: {} })
  atomicWriteConfigText(path, text)
  return { path, exists: true, content: text, parseError: null }
}

function readConfigDocument(path: string): McpConfigDocument {
  try {
    const parsed = parseMcpConfigJson(readFileSync(path, 'utf8'))
    if (!parsed.ok) throw new Error(`Invalid MCP config: ${parsed.error}`)
    return parsed.config
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { mcpServers: {} }
    throw error
  }
}

function inferTransport(entry: McpServerEntry): McpServerDTO['transport'] {
  return typeof entry.url === 'string' ? 'http' : 'stdio'
}

function serverAuth(entry: McpServerEntry): McpServerDTO['auth'] {
  if (typeof entry.url !== 'string') return null
  if (entry.auth !== undefined) {
    // Invalid provider settings should not appear eligible for native OAuth.
    const providerId = entry.auth?.provider
    return typeof providerId === 'string' && providerId.trim() ? { kind: 'provider', providerId } : null
  }
  return Object.keys(entry.headers ?? {}).some(header => header.toLowerCase() === 'authorization')
    ? { kind: 'authorization-header' }
    : { kind: 'oauth' }
}

function serverSummary(entry: McpServerEntry): string {
  if (typeof entry.url === 'string') {
    try {
      const url = new URL(entry.url)
      return `${url.origin}${url.pathname}`
    } catch {
      return '—'
    }
  }
  return typeof entry.command === 'string' && entry.command.trim() ? entry.command : '—'
}

export interface McpLiveServer {
  /** Native server spelling, including extension registrations without tools. */
  name?: string
  status?: McpRuntimeStatus
  tools: McpToolDTO[]
}

export interface McpRosterOptions {
  cwd: string | null
  agentDir: string
  projectTrusted: boolean
  live?: Map<string, McpLiveServer> | null
}

/** Trusted projects can replace a global server or override its exposure and enabled state. */
function readMergedMcpServers({ cwd, agentDir, projectTrusted }: Omit<McpRosterOptions, 'live'>) {
  const merged = new Map<string, { entry: McpServerEntry; effective: McpServerEntry; scope: 'global' | 'project'; path: string; transportPath: string }>()
  for (const scope of ['global', 'project'] as const) {
    if (scope === 'project' && !projectTrusted) continue
    const file = readMcpConfigFile(scope, cwd, agentDir)
    if (!file || file.parseError) continue
    const parsed = parseMcpConfigJson(file.content)
    if (!parsed.ok) continue
    for (const [name, entry] of Object.entries(parsed.config.mcpServers)) {
      if (!MCP_SERVER_NAME.test(name) || !isRecord(entry)) continue
      let effective = entry
      let transportPath = file.path
      if (scope === 'project' && isMcpOverride(entry)) {
        const base = merged.get(name)
        if (!base || mcpServerIssues(name, entry, scope).length) continue
        effective = { ...base.entry, ...entry }
        transportPath = base.transportPath
      }
      merged.set(name, { entry, effective, scope, path: file.path, transportPath })
    }
  }
  return merged
}

/** Main-only endpoint identity; an override's raw DTO need not reveal the base URL. */
export function mcpOAuthTarget(name: string, options: Omit<McpRosterOptions, 'live'>) {
  const server = readMergedMcpServers(options).get(name)
  if (!server || server.effective.enabled === false || typeof server.effective.url !== 'string' ||
    serverAuth(server.effective)?.kind !== 'oauth') return null
  return { sourcePath: server.transportPath, url: server.effective.url }
}

/** Enforce the same global creation boundary both before and after browser authorization. */
export function canInstallMcpOAuthPreset(name: string, sourcePath: string, entry: McpServerEntry, options: McpRosterOptions): boolean {
  if (mcpServerIssues(name, entry, 'global').length || typeof entry.url !== 'string' ||
      !isSecureMcpUrl(entry.url) || entry.enabled === false || serverAuth(entry)?.kind !== 'oauth') return false
  const file = readMcpConfigFile('global', options.cwd, options.agentDir)
  return !!file && file.path === sourcePath && !file.parseError &&
    !buildMcpRoster(options).some(server => mcpServerKey(server.name) === mcpServerKey(name))
}

export function buildMcpRoster({ live, ...options }: McpRosterOptions): McpServerDTO[] {
  const merged = readMergedMcpServers(options)
  const rows: McpServerDTO[] = [...merged].map(([name, { entry, effective, scope, path }]) => {
    const available = live?.get(mcpServerKey(name))
    const disabled = effective.enabled === false
    return {
      name,
      transport: inferTransport(effective),
      auth: serverAuth(effective),
      summary: serverSummary(effective),
      disabled,
      scope,
      sourcePath: path,
      editable: true,
      status: disabled ? 'disabled' : (available?.status ?? 'configured'),
      toolCount: available ? available.tools.length : null,
      exposure: normalizeMcpExposure(effective.exposure) ?? 'codemode',
      entry
    }
  })
  // Pi extensions can register servers with no config file. Keep those read-only.
  const configuredKeys = new Set([...merged.keys()].map(mcpServerKey))
  for (const [name, available] of live ?? []) {
    if (configuredKeys.has(mcpServerKey(name))) continue
    rows.push({
      name: available.name ?? name,
      transport: 'registered',
      auth: null,
      summary: '—',
      disabled: available.status === 'disabled',
      scope: 'external',
      editable: false,
      status: available.status ?? 'configured',
      toolCount: available.tools.length,
      exposure: 'codemode',
      entry: {}
    })
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

export function mcpServerDetail(name: string, tools: McpToolDTO[] = []): McpServerDetailDTO {
  return { name, tools, resources: [], prompts: [], cachedAt: null }
}

function writablePaths(cwd: string | null, agentDir: string): string[] {
  return [join(agentDir, 'mcp.json'), ...(cwd ? [join(cwd, PROJECT_CONFIG_NAME)] : [])]
}

/** Native MCP uses enabled:false. The winning trusted project definition is edited first. */
export function setMcpServerDisabled(
  name: string,
  disabled: boolean,
  options: { cwd: string | null; agentDir: string; projectTrusted: boolean }
): void {
  const paths = options.projectTrusted && options.cwd
    ? [join(options.cwd, PROJECT_CONFIG_NAME), join(options.agentDir, 'mcp.json')]
    : [join(options.agentDir, 'mcp.json')]
  for (const path of paths) {
    if (!existsSync(path)) continue
    const config = readConfigDocument(path)
    const current = config.mcpServers[name]
    if (!isRecord(current)) continue
    const entry = { ...current }
    if (disabled || isMcpOverride(current)) entry.enabled = !disabled
    else delete entry.enabled
    config.mcpServers[name] = entry
    writeConfigDocument(path, config, options)
    return
  }
  throw new Error(`Server "${name}" is not defined in an editable native MCP config file`)
}

export interface McpUpsertPayload {
  targetPath?: string
  scope?: 'global' | 'project'
  originalName?: string | null
  name: string
  entry: McpServerEntry
}

function resolveWritablePath(payload: { targetPath?: string; scope?: 'global' | 'project' }, cwd: string | null, agentDir: string): string {
  const paths = writablePaths(cwd, agentDir)
  if (payload.targetPath) {
    if (!paths.includes(payload.targetPath)) throw new Error('Refusing to write outside the MCP config files')
    return payload.targetPath
  }
  const path = configPath(payload.scope ?? 'global', cwd, agentDir)
  if (!path) throw new Error('No workspace is open for the project scope')
  return path
}

export function upsertMcpServerEntry(payload: McpUpsertPayload, options: McpWriteOptions): void {
  const path = resolveWritablePath(payload, options.cwd, options.agentDir)
  const name = payload.name.trim()
  if (!MCP_SERVER_NAME.test(name)) throw new Error('Invalid MCP server name')
  const config = readConfigDocument(path)
  if (payload.originalName !== undefined) {
    if (payload.originalName !== name && Object.hasOwn(config.mcpServers, name)) {
      throw new Error(`MCP server "${name}" already exists in this configuration`)
    }
    if (payload.originalName !== null && !Object.hasOwn(config.mcpServers, payload.originalName)) {
      throw new Error(`MCP server "${payload.originalName}" no longer exists in this configuration`)
    }
  }
  if (payload.originalName && payload.originalName !== name) delete config.mcpServers[payload.originalName]
  config.mcpServers = { ...config.mcpServers, [name]: payload.entry }
  writeConfigDocument(path, config, options)
}

export function deleteMcpServerEntry(path: string, name: string, options: McpWriteOptions): void {
  if (!writablePaths(options.cwd, options.agentDir).includes(path)) throw new Error('Refusing to write outside the MCP config files')
  const config = readConfigDocument(path)
  if (!(name in config.mcpServers)) return
  delete config.mcpServers[name]
  writeConfigDocument(path, config, options)
}
