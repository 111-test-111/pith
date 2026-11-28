import { InMemoryAuthStorageBackend, loadMcpRuntime, validateMcpServerConfig, type McpSignInHandler } from '@earendil-works/pi-coding-agent'
import type { McpServerEntry } from '../../shared/mcp'

/** Authorize without registering the server or exposing provisional credentials to other sessions. */
export async function signInMcpPreset(options: {
  name: string
  cwd: string
  sourcePath: string
  entry: McpServerEntry
  prompt: Parameters<McpSignInHandler>[1]
  signal: AbortSignal
  install: () => void
}): Promise<'added' | 'workiq-not-enabled'> {
  const { name, cwd, sourcePath, entry, prompt, signal, install } = options
  const config = validateMcpServerConfig(name, entry)
  if (typeof config === 'string' || !('url' in config)) throw new Error('Invalid MCP OAuth preset')
  const runtime = await loadMcpRuntime()
  signal.throwIfAborted()
  const credentials = new runtime.McpOAuthCredentialStore(new InMemoryAuthStorageBackend())
  const probe = new runtime.McpServerConnection({
    entry: { name, config, source: sourcePath, scope: 'global' }, cwd,
    credentials, createTransport: runtime.createDefaultTransport, onTools: () => {}
  })
  const url = probe.oauthUrl
  if (!url) throw new Error('MCP preset does not use OAuth')
  const temporary = credentials.forServer(name, url)
  let closing: Promise<void> | undefined
  const close = () => closing ??= probe.close().catch(() => {})
  const abort = () => { void close() }
  signal.addEventListener('abort', abort, { once: true })
  try {
    // Some servers only advertise their resource metadata URL in the HTTP challenge.
    await probe.getClient().catch(() => undefined)
    signal.throwIfAborted()
    await runtime.signInMcpServer({ serverUrl: url, store: temporary, settings: probe.oauthSettings(), challenge: probe.challenge, prompt, signal })
  } catch (error) {
    // Match Entra's code and the public Work IQ resource ID. Keep the tenant and trace details out of IPC.
    if (error instanceof Error && /^AADSTS650052\b/.test(error.message) &&
        /\bfdcc1f02-fc51-4226-8753-f668596af7f7\b/i.test(error.message)) return 'workiq-not-enabled'
    throw error
  } finally {
    signal.removeEventListener('abort', abort)
    await close()
  }

  signal.throwIfAborted()
  const granted = await temporary.load()
  if (!granted?.tokens) throw new Error('MCP authorization returned no credentials')
  const persistent = new runtime.McpOAuthCredentialStore()
  const destination = persistent.forServer(name, url)
  await destination.withRefreshLock(async () => {
    signal.throwIfAborted()
    const previous = await destination.load()
    signal.throwIfAborted()
    await destination.save(granted)
    try {
      signal.throwIfAborted()
      install()
    } catch (error) {
      if (previous) await destination.save(previous)
      else persistent.remove(name, url)
      throw error
    }
  })
  return 'added'
}
