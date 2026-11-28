import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

async function bodyOf(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

/** A loopback OAuth provider and streamable-HTTP MCP server using PKCE. */
export async function createMcpOAuthFixture({ oauth = {}, toolNames = ['authorized_echo'] } = {}) {
  const { clientId = 'fixture-client', authServerMetadataUrl, scope } = oauth
  const metadataPath = authServerMetadataUrl ? new URL(authServerMetadataUrl).pathname : '/.well-known/oauth-authorization-server'
  let origin
  let nextCode = 0
  const codes = new Map()
  const tokens = new Set()

  const handler = async (request, response) => {
    const url = new URL(request.url, origin)
    const json = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(body))
    }
    if (url.pathname.startsWith('/.well-known/oauth-protected-resource')) {
      return json(200, { resource: origin + '/mcp', authorization_servers: [origin] })
    }
    if (url.pathname === metadataPath) {
      return json(200, {
        issuer: origin, authorization_endpoint: origin + '/authorize', token_endpoint: origin + '/token',
        response_types_supported: ['code'], grant_types_supported: ['authorization_code'],
        code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none']
      })
    }
    if (url.pathname === '/authorize') {
      const query = url.searchParams
      const redirectUri = query.get('redirect_uri')
      const challenge = query.get('code_challenge')
      const state = query.get('state')
      if (!challenge || !state || !redirectUri || query.get('code_challenge_method') !== 'S256' ||
          query.get('client_id') !== clientId || (scope && query.get('scope') !== scope)) {
        return json(400, { error: 'invalid_request' })
      }
      const code = 'fixture-code-' + ++nextCode
      codes.set(code, { challenge, redirectUri })
      const redirect = new URL(redirectUri)
      redirect.searchParams.set('code', code)
      redirect.searchParams.set('state', state)
      response.writeHead(302, { Location: redirect.href })
      return response.end()
    }
    if (url.pathname === '/token' && request.method === 'POST') {
      const form = new URLSearchParams(await bodyOf(request))
      const code = form.get('code')
      const saved = codes.get(code)
      const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url')
      if (!saved || saved.challenge !== challenge || saved.redirectUri !== form.get('redirect_uri') ||
          form.get('grant_type') !== 'authorization_code' || form.get('client_id') !== clientId) {
        return json(400, { error: 'invalid_grant' })
      }
      codes.delete(code)
      const token = 'fixture-access-' + code
      tokens.add(token)
      return json(200, { access_token: token, token_type: 'Bearer', expires_in: 3600 })
    }
    if (url.pathname !== '/mcp') return json(404, {})
    if (!tokens.has(request.headers.authorization?.replace(/^Bearer /, ''))) {
      response.writeHead(401, { 'WWW-Authenticate': 'Bearer resource_metadata="' + origin + '/.well-known/oauth-protected-resource"' })
      return response.end('{}')
    }
    if (request.method !== 'POST') return json(405, {})
    const rpc = JSON.parse(await bodyOf(request))
    if (rpc.id === undefined) { response.writeHead(202); return response.end() }
    const result = rpc.method === 'initialize'
      ? { protocolVersion: rpc.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'oauth-fixture', version: '1' } }
      : rpc.method === 'tools/list'
        ? { tools: toolNames.map(name => ({ name, description: 'Authorized tool', inputSchema: { type: 'object', properties: {} } })) }
        : {}
    return json(200, { jsonrpc: '2.0', id: rpc.id, result })
  }

  const server = createServer((request, response) => {
    void handler(request, response).catch(() => { response.writeHead(500); response.end() })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  origin = 'http://127.0.0.1:' + server.address().port
  return {
    entry: { url: origin + '/mcp', oauth: { ...oauth, clientId, ...(authServerMetadataUrl && { authServerMetadataUrl: origin + metadataPath }) } },
    get exchanges() { return tokens.size },
    async authorize(url) {
      const response = await fetch(url)
      await response.text()
      if (!response.ok) throw new Error('The loopback OAuth callback failed')
    },
    close() {
      server.closeAllConnections()
      return new Promise(resolve => server.close(resolve))
    }
  }
}
