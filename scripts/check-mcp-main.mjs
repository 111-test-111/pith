/** Native MCP config boundary, roster, and write checks. Real user files are read only. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const root = await mkdtemp(join(tmpdir(), 'pith-native-mcp-'))
const agentDir = join(root, 'agent')
const cwd = join(root, 'workspace')
await mkdir(join(cwd, '.pi'), { recursive: true })
await mkdir(agentDir, { recursive: true })

const bundleDir = join(repo, 'node_modules', '.cache', 'pith-native-mcp-check')
await mkdir(bundleDir, { recursive: true })
await build({
  entryPoints: {
    mcp: join(repo, 'src/main/pi/mcp.ts'),
    editor: join(repo, 'src/renderer/src/lib/mcp-config.ts'),
    presets: join(repo, 'src/renderer/src/lib/mcp-presets.ts')
  },
  outdir: bundleDir,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'error'
})
const mcp = await import(pathToFileURL(join(bundleDir, 'mcp.mjs')).href)
const editor = await import(pathToFileURL(join(bundleDir, 'editor.mjs')).href)
const { MCP_PRESETS, buildMcpPreset, findMcpPreset } = await import(pathToFileURL(join(bundleDir, 'presets.mjs')).href)
const sdk = import.meta.resolve('@earendil-works/pi-coding-agent')
const { validateMcpServerConfig } = await import(new URL('./core/mcp-servers.js', sdk))

const globalPath = join(agentDir, 'mcp.json')
const projectPath = join(cwd, '.pi', 'mcp.json')
const oldProjectPath = join(cwd, '.mcp.json')
const globalConfig = {
  autoEnableCodemode: true,
  mcpServers: {
    beui: { url: 'https://example.com/mcp?token=secret', headers: { Authorization: 'Bearer ${TOKEN}' }, exposure: 'codemode' },
    duplicate: { command: 'npx', args: ['-y', 'server'], enabled: false }
  }
}
const projectConfig = {
  $schema: 'https://pi.dev/schemas/mcp.schema.json',
  mcpServers: {
    duplicate: { url: 'https://project.example/mcp', protocol: '2026-07-28', exposure: 'direct', toolExposure: { 'write_*': 'hidden' } },
    local: { command: 'node', protocol: 'auto', args: ['server.mjs'], env: { API_KEY: '${API_KEY}' } }
  }
}
assert.equal(editor.validateMcpConfigDocument(projectConfig, 'project'), null)
const edited = editor.upsertMcpServer(projectConfig, editor.serverEntryToForm('duplicate', projectConfig.mcpServers.duplicate))
assert.equal(edited.mcpServers.duplicate.protocol, '2026-07-28')
assert.equal(edited.$schema, projectConfig.$schema)
const stdioForm = editor.serverEntryToForm('local', projectConfig.mcpServers.local)
assert.equal(editor.formToServerEntry(stdioForm).protocol,'auto')
stdioForm.protocol = '2026-07-28'
assert.equal(editor.formToServerEntry(stdioForm).protocol,'2026-07-28')
assert(!('protocol' in editor.formToServerEntry(editor.createEmptyMcpServerForm())))
assert.equal(editor.validateMcpConfigDocument({ mcpServers: { override: { enabled: false, protocol: 'auto' } } }, 'project'), 'override.protocol')
assert.equal(editor.validateMcpConfigDocument({ ...projectConfig, $schema: 3 }), '$schema')
const invalidProtocol = { mcpServers: { bad: { command: 'node', protocol: 'unknown' } } }
assert.equal(editor.validateMcpConfigDocument(invalidProtocol), 'bad.protocol')
await writeFile(globalPath, '\uFEFF' + JSON.stringify(globalConfig, null, 2))
await writeFile(projectPath, JSON.stringify(projectConfig, null, 2))
await writeFile(oldProjectPath, JSON.stringify({ mcpServers: { ignored: { command: 'old' } } }))

assert.equal(mcp.readMcpConfigFile('project', cwd, agentDir).path, projectPath, 'project path is .pi/mcp.json')
assert.ok(mcp.parseMcpConfigJson('{').ok === false, 'invalid JSON rejected')
assert.ok(mcp.parseMcpConfigJson('[]').ok === false, 'non-object root rejected')
assert.ok(mcp.parseMcpConfigJson('{"mcpServers":[]}').ok === false, 'non-object roster rejected')
assert.deepEqual(
  mcp.readMcpConfigIssues(cwd, agentDir, true).map((issue) => issue.code),
  ['legacyProjectPath'],
  'native fields accepted; legacy project path gets a migration hint'
)

const live = new Map([
  ['beui', { tools: [{ name: 'inspect', description: 'Inspect', exposure: 'codemode' }] }],
  ['registered', { tools: [{ name: 'ping' }] }]
])
const roster = mcp.buildMcpRoster({ cwd, agentDir, projectTrusted: true, live })
assert.deepEqual(roster.map((server) => server.name), ['beui', 'duplicate', 'local', 'registered'])
assert.equal(roster.find((server) => server.name === 'duplicate').scope, 'project', 'trusted project wins')
assert.equal(roster.find((server) => server.name === 'duplicate').exposure, 'direct', 'native exposure visible')
assert.equal(roster.find((server) => server.name === 'beui').toolCount, 1, 'live SDK tool count visible')
assert.equal(roster.find((server) => server.name === 'beui').status, 'configured', 'no invented connected state')
assert.equal(roster.find((server) => server.name === 'beui').summary, 'https://example.com/mcp', 'URL credentials not shown')
assert.deepEqual(roster.find((server) => server.name === 'beui').auth, { kind: 'authorization-header' }, 'header auth exposes no value')
assert.deepEqual(roster.find((server) => server.name === 'duplicate').auth, { kind: 'oauth' }, 'an HTTP server without explicit auth uses OAuth')
assert.equal(roster.find((server) => server.name === 'local').auth, null)
assert.equal(roster.find((server) => server.name === 'registered').transport, 'registered', 'extension server is not called stdio')
assert.equal(roster.find((server) => server.name === 'registered').auth, null)
const untrusted = mcp.buildMcpRoster({ cwd, agentDir, projectTrusted: false })
assert.equal(untrusted.find((server) => server.name === 'duplicate').disabled, true, 'untrusted project is ignored')
assert.ok(mcp.readMcpConfigIssues(cwd, agentDir, false).some((issue) => issue.code === 'untrustedProject'))
assert.equal(mcp.mcpServerDetail('beui', live.get('beui').tools).tools[0].name, 'inspect', 'detail comes from live tools')

const initialGlobal = await readFile(globalPath, 'utf8')
assert.throws(() => mcp.writeMcpConfigFile('global', JSON.stringify(invalidProtocol), cwd, agentDir, true,
  { path: globalPath, content: initialGlobal }), /protocol/)
assert.throws(() => mcp.upsertMcpServerEntry({ name: 'beui', originalName: null, entry: { command: 'node' } }, { cwd, agentDir }), /already exists/)
assert.throws(() => mcp.upsertMcpServerEntry({ name: 'beui', originalName: 'duplicate', entry: { command: 'node' } }, { cwd, agentDir }), /already exists/)
assert.throws(() => mcp.upsertMcpServerEntry({ name: 'removed', originalName: 'removed', entry: { command: 'node' } }, { cwd, agentDir }), /no longer exists/)
assert.throws(() => mcp.writeMcpConfigFile('global', '{}', cwd, agentDir, true, { path: globalPath, content: '{}' }), /changed while editing/)
assert.throws(() => mcp.writeMcpConfigFile('project', '{}', cwd, agentDir, true, { path: globalPath, content: initialGlobal }), /path changed/)
assert.equal(await readFile(globalPath, 'utf8'), initialGlobal, 'rejecting duplicates or stale drafts preserves the file bytes')

// A toggle edits the winning native definition, preserving secrets and unrelated fields.
mcp.setMcpServerDisabled('duplicate', true, { cwd, agentDir, projectTrusted: true })
let projectOnDisk = JSON.parse(await readFile(projectPath, 'utf8'))
assert.equal(projectOnDisk.mcpServers.duplicate.enabled, false)
assert.equal(projectOnDisk.mcpServers.duplicate.toolExposure['write_*'], 'hidden')
assert.equal(projectOnDisk.mcpServers.duplicate.protocol, '2026-07-28')
assert.equal(projectOnDisk.$schema, projectConfig.$schema)
assert.equal(globalConfig.mcpServers.beui.headers.Authorization, 'Bearer ${TOKEN}')
mcp.setMcpServerDisabled('duplicate', false, { cwd, agentDir, projectTrusted: true })
projectOnDisk = JSON.parse(await readFile(projectPath, 'utf8'))
assert.ok(!('enabled' in projectOnDisk.mcpServers.duplicate), 'enable removes default key')

mcp.upsertMcpServerEntry(
  { targetPath: projectPath, originalName: 'local', name: 'renamed', entry: { command: 'node', args: ['new.mjs'], exposure: 'deferred' } },
  { cwd, agentDir }
)
projectOnDisk = JSON.parse(await readFile(projectPath, 'utf8'))
assert.ok(!projectOnDisk.mcpServers.local && projectOnDisk.mcpServers.renamed)
mcp.deleteMcpServerEntry(projectPath, 'renamed', { cwd, agentDir })
projectOnDisk = JSON.parse(await readFile(projectPath, 'utf8'))
assert.ok(!projectOnDisk.mcpServers.renamed)
assert.throws(
  () => mcp.upsertMcpServerEntry({ targetPath: oldProjectPath, name: 'x', entry: { command: 'x' } }, { cwd, agentDir }),
  /outside the MCP config files/,
  'legacy .mcp.json is never overwritten'
)

const legacy = {
  mcpServers: {
    old: { command: 'run', disabled: true, auth: 'oauth', includeTools: ['read'] }
  }
}
await writeFile(globalPath, JSON.stringify(legacy, null, 2))
const issues = mcp.readMcpConfigIssues(cwd, agentDir, true)
assert.ok(issues.some((issue) => issue.name === 'old' && issue.field === 'disabled'))
assert.ok(issues.some((issue) => issue.name === 'old' && issue.field === 'auth'))
assert.ok(issues.some((issue) => issue.name === 'old' && issue.field === 'includeTools'))
const untouched = await readFile(globalPath, 'utf8')
assert.throws(
  () => mcp.setMcpServerDisabled('old', true, { cwd, agentDir, projectTrusted: true }),
  /Invalid native MCP/,
  'editing legacy document requires migration first'
)
assert.equal(await readFile(globalPath, 'utf8'), untouched, 'invalid write does not change credentials/config')
assert.throws(
  () => mcp.writeMcpConfigFile('global', '{"mcpServers":{"old":{"socket":"/tmp/x"}}}', cwd, agentDir),
  /Invalid native MCP/,
  'unsupported socket cannot silently enter native config'
)

const nativeEntry = {
  url: 'https://native.example/mcp', description: 'Native server discovery',
  auth: { provider: 'anthropic' }, exposure: 'codemode-deferred',
  toolExposure: { 'read-*': 'codemode-deferred' },
  oauth: { clientId: 'registered', clientSecret: '${MCP_SECRET}', callbackPort: 8000,
    callbackUrl: 'http://127.0.0.1:8000/callback', scope: 'read', clientName: 'Pith',
    authServerMetadataUrl: 'https://auth.example/.well-known/oauth-authorization-server' }
}
mcp.writeMcpConfigFile('global', JSON.stringify({ mcpServers: { 'native-server': nativeEntry } }), cwd, agentDir)
const nativeLive = new Map([['native_server', { tools: [{ name: 'mcp__native_server__read_file', exposure: 'deferred' }] }]])
const nativeRoster = mcp.buildMcpRoster({ cwd, agentDir, projectTrusted: true, live: nativeLive })
assert.equal(nativeRoster.filter(row => row.name === 'native-server' || row.name === 'native_server').length, 1,
  'a normalized SDK namespace has exactly one editable config row')
assert.equal(nativeRoster.find(row => row.name === 'native-server').toolCount, 1)
assert.equal(nativeRoster.find(row => row.name === 'native-server').exposure, 'codemode', 'legacy exposure aliases display canonically')
assert(!mcp.readMcpConfigIssues(cwd, agentDir, true).some(issue => issue.name === 'native-server'), 'native auth, OAuth and exposure fields are accepted')
mcp.setMcpServerDisabled('native-server', true, { cwd, agentDir, projectTrusted: true })
assert.deepEqual(JSON.parse(await readFile(globalPath, 'utf8')).mcpServers['native-server'], { ...nativeEntry, enabled: false },
  'toggling preserves provider auth, every OAuth field and raw exposure aliases')
const globalBefore = await readFile(globalPath, 'utf8')
for (const entry of [
  { ...nativeEntry, description: 42 },
  { ...nativeEntry, url: 'http://remote.example/mcp' },
  { ...nativeEntry, auth: { provider: '' } },
  { ...nativeEntry, oauth: { clientName: ' ' } },
  { ...nativeEntry, oauth: { authServerMetadataUrl: 'http://remote.example/auth' } }
]) {
  assert.throws(() => mcp.upsertMcpServerEntry({ name: 'invalid', entry }, { cwd, agentDir }), /Invalid native MCP/)
  assert.equal(await readFile(globalPath, 'utf8'), globalBefore, 'rejected writes leave the complete config unchanged')
}
const projectBefore = await readFile(projectPath, 'utf8')
assert.throws(() => mcp.upsertMcpServerEntry({ scope: 'project', name: 'credentials', entry: nativeEntry }, { cwd, agentDir }), /Invalid native MCP.*auth/)
assert.throws(() => mcp.upsertMcpServerEntry({ scope: 'project', name: 'native_server', entry: { command: 'node' } }, { cwd, agentDir }), /name conflicts/)
assert.equal(await readFile(projectPath, 'utf8'), projectBefore, 'project auth and cross-file namespace collisions fail before writing')
assert.throws(() => mcp.writeMcpConfigFile('global', JSON.stringify({ mcpServers: {
  'same-name': { command: 'node' }, same_name: { command: 'node' }
} }), cwd, agentDir), /Invalid native MCP/)
mcp.upsertMcpServerEntry({ scope: 'project', name: 'native-server', entry: { command: 'node' } }, { cwd, agentDir })
assert.equal(mcp.buildMcpRoster({ cwd, agentDir, projectTrusted: true, live: nativeLive }).find(row => row.name === 'native-server').scope, 'project',
  'exact-name project overrides still work')
assert.equal(await readFile(globalPath, 'utf8'), globalBefore, 'project overrides never rewrite global credentials')

const projectOverride = { enabled: true, toolExposure: { 'read-*': 'direct' } }
mcp.upsertMcpServerEntry({ scope: 'project', name: 'native-server', entry: projectOverride }, { cwd, agentDir })
const inherited = mcp.buildMcpRoster({ cwd, agentDir, projectTrusted: true }).find(row => row.name === 'native-server')
assert.equal(inherited.transport, 'http')
assert.equal(inherited.summary, 'https://native.example/mcp')
assert.equal(inherited.disabled, false)
assert.deepEqual(inherited.auth, { kind: 'provider', providerId: 'anthropic' }, 'the override inherits provider auth from the global definition')
assert.deepEqual(inherited.entry, projectOverride, 'the editor receives only project-owned fields')
assert(mcp.buildMcpRoster({ cwd, agentDir, projectTrusted: false }).find(row => row.name === 'native-server').disabled)
for (const disabled of [true, false]) mcp.setMcpServerDisabled('native-server', disabled, { cwd, agentDir, projectTrusted: true })
assert.deepEqual(JSON.parse(await readFile(projectPath, 'utf8')).mcpServers['native-server'], projectOverride)
assert.equal(await readFile(globalPath, 'utf8'), globalBefore)
assert.throws(() => mcp.upsertMcpServerEntry({ scope: 'project', name: 'orphan', entry: projectOverride }, { cwd, agentDir }))
const register = oauth => mcp.upsertMcpServerEntry({ name: 'registration', entry: { url: nativeEntry.url, oauth } }, { cwd, agentDir })
for (const clientRegistration of ['auto', 'dcr', 'cimd']) register({ clientRegistration })
assert.throws(() => register({ clientRegistration: 'cimd', clientId: 'fixed' }))
assert.throws(() => register({ clientRegistration: 'cimd', callbackUrl: 'http://localhost/other' }))
assert.throws(() => register({ clientRegistration: 'other' }))
mcp.upsertMcpServerEntry({ name: 'explicit-header', entry: { url: nativeEntry.url, headers: { aUtHoRiZaTiOn: 'Bearer ${TOKEN}' } } }, { cwd, agentDir })
mcp.upsertMcpServerEntry({ name: 'explicit-header', scope: 'project', entry: { exposure: 'direct' } }, { cwd, agentDir })
const header = mcp.buildMcpRoster({ cwd, agentDir, projectTrusted: true }).find(row => row.name === 'explicit-header')
assert.deepEqual(header.auth, { kind: 'authorization-header' }, 'mixed-case Authorization still excludes OAuth through an override')
assert.deepEqual(header.entry, { exposure: 'direct' })

// Validate the complete shipped catalog against the installed SDK, without connecting to services.
const values = {
  github: { token: '${GITHUB_TOKEN}' },
  slack: { clientId: '1000.1000', clientSecret: '${SLACK_CLIENT_SECRET}', callbackUrl: 'http://localhost:3179/callback' },
  workiq: { tenantId: '12345678-ABCD-4321-8765-123456789012', clientId: '23456789-abcd-4321-8765-123456789012' },
  firecrawl: { key: '!literal$key' },
  postgres: { dsn: 'postgresql://user:pass@localhost:5432/test' },
  sqlite: { dsn: 'sqlite:///workspace/A B.db' },
  mongodb: { dsn: '${MONGODB_URL}' },
  vercel: { clientId: 'https://agent.example/client.json' }
}
assert.equal(new Set(MCP_PRESETS.map(preset => preset.id)).size, MCP_PRESETS.length, 'catalog IDs are unique')
assert.equal(findMcpPreset('Chrome_DevTools')?.id, 'chrome-devtools')
assert.equal(findMcpPreset('PostgreSQL')?.id, 'postgres')
assert.equal(findMcpPreset('Outlook')?.id, 'workiq')
assert.equal(findMcpPreset('Work IQ')?.id, 'workiq')
const entries = {}
for (const preset of MCP_PRESETS) {
  assert.equal(new URL(preset.docs).protocol, 'https:')
  assert(preset.tools.length > 0)
  const result = buildMcpPreset(preset, values[preset.id] ?? {})
  if (preset.id === 'figma') {
    assert.equal(result.error, 'mcp.catalog.docsOnly')
    continue
  }
  assert.ok(result.entry, `${preset.id} should produce a native entry: ${result.error}`)
  const validated = validateMcpServerConfig(preset.id, result.entry)
  assert.equal(typeof validated, 'object', typeof validated === 'string' ? validated : preset.id)
  entries[preset.id] = result.entry
}
assert.deepEqual(entries.context7, { url: 'https://mcp.context7.com/mcp' }, 'empty optional key leaves out the entire header')
assert.deepEqual(entries.huggingface, { url: 'https://huggingface.co/mcp' })
assert.deepEqual(entries.github.headers, { Authorization: 'Bearer ${GITHUB_TOKEN}' })
assert.deepEqual(entries.firecrawl.env, { FIRECRAWL_API_KEY: '$!literal$$key' }, 'a literal credential does not activate Pi command syntax or interpolation')
assert.deepEqual(entries.postgres.env, { DSN: values.postgres.dsn }, 'DBHub accepts the DSN from its environment')
assert.ok(!entries.postgres.args.includes(values.postgres.dsn), 'database password stays out of process arguments')
assert.equal(entries.sqlite.args.at(-1), values.sqlite.dsn, 'SQLite paths with spaces form one argument')
assert.deepEqual(entries.mongodb, {
  command: 'npx', args: ['-y', 'mongodb-mcp-server@latest', '--readOnly'], env: { MDB_MCP_CONNECTION_STRING: '${MONGODB_URL}' }
}, 'MongoDB starts in the documented read-only mode')
assert.deepEqual(entries.slack.oauth, { clientId: values.slack.clientId, clientSecret: values.slack.clientSecret, callbackUrl: values.slack.callbackUrl })
assert.deepEqual(entries.vercel.oauth, { clientId: values.vercel.clientId, callbackUrl: 'http://localhost:3000/callback' })
assert.deepEqual(entries.workiq, {
  url: 'https://workiq.svc.cloud.microsoft/mcp',
  oauth: {
    clientId: values.workiq.clientId,
    callbackUrl: 'http://localhost/work-iq/callback',
    authServerMetadataUrl: 'https://login.microsoftonline.com/12345678-abcd-4321-8765-123456789012/v2.0/.well-known/openid-configuration',
    scope: 'offline_access api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask api://workiq.svc.cloud.microsoft/WorkIQ.Act'
  }
}, 'Work IQ uses the supplied Entra app and tenant with a desktop loopback callback')
const buildPreset = (id, input) => buildMcpPreset(findMcpPreset(id), input)
assert.equal(buildPreset('github', {}).error, 'mcp.catalog.requiredField')
assert.equal(buildPreset('workiq', { ...values.workiq, tenantId: 'organizations' }).error, 'mcp.catalog.invalidEntraId')
assert.equal(buildPreset('workiq', { ...values.workiq, clientId: '' }).error, 'mcp.catalog.requiredField')
assert.equal(buildPreset('gitlab', { host: 'https://git.example:8443/' }).entry.url, 'https://git.example:8443/api/v4/mcp')
for (const host of ['git.example/path', 'git.example#frag', 'git.example@other.example', 'http://git.example']) {
  assert.equal(buildPreset('gitlab', { host }).error, 'mcp.catalog.invalidGitlabHost', host)
}
for (const callbackUrl of ['https://example.com/callback', 'http://localhost/callback', 'http://localhost:0/callback', 'http://name@localhost:3179/callback']) {
  assert.equal(buildPreset('slack', { ...values.slack, callbackUrl }).error, 'mcp.catalog.invalidCallback', callbackUrl)
}
for (const dsn of ['sqlite://./data/A%3FB.db', 'sqlite://:memory:']) {
  assert.equal(buildPreset('sqlite', { dsn }).entry.args.at(-1), dsn, 'DBHub accepts two-slash SQLite DSNs')
}
for (const dsn of ['sqlite:///', 'sqlite:///A?B.db']) {
  assert.equal(buildPreset('sqlite', { dsn }).error, 'mcp.catalog.invalidSqlite', dsn)
}

console.log('PASS: native MCP paths, precedence, normalized roster, native auth, OAuth registration and overrides, aliases, namespace collisions and atomic rejected writes')
console.log('PASS: built-in MCP entries, native SDK validation, OAuth fields, optional credentials and safe process arguments')
