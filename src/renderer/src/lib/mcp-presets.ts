import { mcpServerIssues, mcpServerKey, type McpServerEntry } from '../../../shared/mcp'
import type { MessageKey } from '@/i18n/locales/en'

export const MCP_PRESET_CATEGORIES = ['developer', 'browser', 'work', 'data', 'knowledge'] as const
type McpPresetCategory = (typeof MCP_PRESET_CATEGORIES)[number]

export interface McpPresetField {
  id: string
  label: MessageKey
  placeholder?: string
  help?: MessageKey
  secret?: boolean
  optional?: boolean
  initial?: string
  validate?: (value: string) => MessageKey | undefined
}

type FieldValues = Record<string, string>
type Connection =
  | { kind: 'documentation' }
  | { kind: 'http' | 'oauth' | 'stdio'; fields?: readonly McpPresetField[]; build: (values: FieldValues) => McpServerEntry }

export interface McpPreset {
  id: string
  name: string
  aliases?: readonly string[]
  vendor: string
  category: McpPresetCategory
  connection: Connection
  docs: string
  tools: readonly string[]
  setupHint?: MessageKey
}

const ENV_REFERENCE = /^\$\{[A-Za-z_][A-Za-z_0-9]*\}$/

/** Pi interprets leading ! as a command and $ as interpolation in these fields. */
function nativeConfigValue(value: string): string {
  if (ENV_REFERENCE.test(value)) return value
  const escaped = value.replaceAll('$', () => '$$')
  return escaped.startsWith('!') ? `$${escaped}` : escaped
}

function gitlabHost(value: string): string | undefined {
  const match = /^(?:https:\/\/)?([^/@?#\\\s]+)\/?$/i.exec(value)
  if (!match) return
  const url = `https://${match[1]}`
  return URL.canParse(url) ? new URL(url).host : undefined
}

const callbackField: McpPresetField = {
  id: 'callbackUrl', label: 'mcp.oauthCallbackUrl', placeholder: 'http://localhost:3000/callback', help: 'mcp.catalog.callbackHelp',
  validate: (value) => {
    const url = URL.canParse(value) ? new URL(value) : null
    if (!url || !url.port || url.port === '0' || url.username || url.password || /[?#]/.test(value) ||
        mcpServerIssues('callback', { url: 'https://example.com', oauth: { callbackUrl: value } }, 'global').length) {
      return 'mcp.catalog.invalidCallback'
    }
  }
}

const postgresField: McpPresetField = {
  id: 'dsn', label: 'mcp.catalog.connectionString', placeholder: 'postgresql://user:pass@host:5432/db',
  help: 'mcp.catalog.databaseSecretHelp', secret: true,
  validate: (value) => {
    if (!ENV_REFERENCE.test(value) && (!/^postgres(?:ql)?:\/\//.test(value) || !URL.canParse(value))) {
      return 'mcp.catalog.invalidPostgres'
    }
  }
}

const dbhubArgs = ['-y', '@bytebase/dbhub@latest', '--transport', 'stdio']
const WORK_IQ_RESOURCE = 'api://workiq.svc.cloud.microsoft'
const ENTRA_ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function validateEntraId(value: string): MessageKey | undefined {
  return ENTRA_ID_PATTERN.test(value) ? undefined : 'mcp.catalog.invalidEntraId'
}

const npmServer = (name: string): Connection => ({ kind: 'stdio', build: () => ({ command: 'npx', args: ['-y', name] }) })
const oauthServer = (url: string): Connection => ({ kind: 'oauth', build: () => ({ url }) })

export const MCP_PRESETS = [
  {
    id: 'github', name: 'GitHub', vendor: 'GitHub', category: 'developer', docs: 'https://github.com/github/github-mcp-server',
    tools: ['list_issues', 'search_code', 'get_file_contents', 'create_pull_request'],
    connection: {
      kind: 'http',
      fields: [{ id: 'token', label: 'mcp.catalog.personalAccessToken', placeholder: 'github_pat_…', help: 'mcp.catalog.githubTokenHelp', secret: true }],
      build: ({ token }) => ({ url: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: `Bearer ${nativeConfigValue(token)}` } })
    }
  },
  {
    id: 'gitlab', name: 'GitLab', vendor: 'GitLab', category: 'developer', docs: 'https://docs.gitlab.com/user/model_context_protocol/mcp_server/',
    tools: ['list_merge_requests', 'get_merge_request', 'get_pipeline', 'save_work_item'],
    connection: {
      kind: 'oauth',
      fields: [{ id: 'host', label: 'mcp.catalog.gitlabHost', initial: 'gitlab.com', optional: true, help: 'mcp.catalog.gitlabHostHelp',
        validate: (value) => gitlabHost(value) ? undefined : 'mcp.catalog.invalidGitlabHost' }],
      build: ({ host }) => ({ url: `https://${gitlabHost(host)}/api/v4/mcp` })
    }
  },
  {
    id: 'git', name: 'Git', vendor: 'Model Context Protocol', category: 'developer', docs: 'https://github.com/modelcontextprotocol/servers/tree/main/src/git',
    tools: ['git_status', 'git_diff', 'git_log', 'git_commit'],
    connection: { kind: 'stdio', build: () => ({ command: 'uvx', args: ['mcp-server-git'] }) }
  },
  {
    id: 'sentry', name: 'Sentry', vendor: 'Sentry', category: 'developer', docs: 'https://mcp.sentry.dev',
    tools: ['search_issues', 'get_sentry_resource', 'find_projects'], connection: oauthServer('https://mcp.sentry.dev/mcp')
  },
  {
    id: 'playwright', name: 'Playwright', vendor: 'Microsoft', category: 'browser', docs: 'https://github.com/microsoft/playwright-mcp',
    tools: ['browser_navigate', 'browser_snapshot', 'browser_click', 'browser_take_screenshot'], connection: npmServer('@playwright/mcp@latest')
  },
  {
    id: 'chrome-devtools', name: 'Chrome DevTools', vendor: 'Google', category: 'browser', docs: 'https://github.com/ChromeDevTools/chrome-devtools-mcp',
    tools: ['navigate_page', 'list_console_messages', 'performance_start_trace', 'take_screenshot'], connection: npmServer('chrome-devtools-mcp@latest')
  },
  {
    id: 'firecrawl', name: 'Firecrawl', vendor: 'Firecrawl', category: 'browser', docs: 'https://github.com/firecrawl/firecrawl-mcp-server',
    tools: ['firecrawl_scrape', 'firecrawl_search', 'firecrawl_map', 'firecrawl_crawl'],
    connection: {
      kind: 'stdio',
      fields: [{ id: 'key', label: 'mcp.catalog.apiKey', placeholder: 'fc-…', help: 'mcp.catalog.firecrawlKeyHelp', secret: true }],
      build: ({ key }) => ({ command: 'npx', args: ['-y', 'firecrawl-mcp'], env: { FIRECRAWL_API_KEY: nativeConfigValue(key) } })
    }
  },
  {
    id: 'slack', name: 'Slack', vendor: 'Slack', category: 'work', docs: 'https://docs.slack.dev/ai/slack-mcp-server/',
    tools: ['slack_search_public', 'slack_read_channel', 'slack_complete_file_upload'],
    connection: {
      kind: 'oauth',
      fields: [{ id: 'clientId', label: 'mcp.oauthClientId', help: 'mcp.catalog.slackClientHelp' },
        { id: 'clientSecret', label: 'mcp.oauthClientSecret', help: 'mcp.catalog.slackSecretHelp', secret: true }, callbackField],
      build: ({ clientId, clientSecret, callbackUrl }) => ({
        url: 'https://mcp.slack.com/mcp', oauth: { clientId, clientSecret: nativeConfigValue(clientSecret), callbackUrl }
      })
    }
  },
  {
    id: 'workiq', name: 'Work IQ', aliases: ['Outlook'], vendor: 'Microsoft', category: 'work',
    docs: 'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview',
    tools: ['search_paths', 'fetch', 'create_entity', 'update_entity', 'do_action'],
    setupHint: 'mcp.catalog.workiqSetup',
    connection: {
      kind: 'oauth',
      fields: [
        { id: 'tenantId', label: 'mcp.catalog.entraTenantId', validate: validateEntraId },
        { id: 'clientId', label: 'mcp.catalog.entraClientId', validate: validateEntraId }
      ],
      build: ({ tenantId, clientId }) => ({
        url: 'https://workiq.svc.cloud.microsoft/mcp',
        oauth: {
          clientId,
          callbackUrl: 'http://localhost/work-iq/callback',
          authServerMetadataUrl: `https://login.microsoftonline.com/${tenantId.toLowerCase()}/v2.0/.well-known/openid-configuration`,
          scope: `offline_access ${WORK_IQ_RESOURCE}/WorkIQAgent.Ask ${WORK_IQ_RESOURCE}/WorkIQ.Act`
        }
      })
    }
  },
  {
    id: 'notion', name: 'Notion', vendor: 'Notion', category: 'work', docs: 'https://developers.notion.com/guides/mcp/get-started-with-mcp',
    tools: ['notion-search', 'notion-fetch', 'notion-update-page'], connection: oauthServer('https://mcp.notion.com/mcp')
  },
  {
    id: 'linear', name: 'Linear', vendor: 'Linear', category: 'work', docs: 'https://linear.app/docs/mcp',
    tools: ['list_issues', 'save_issue', 'list_projects'], connection: oauthServer('https://mcp.linear.app/mcp')
  },
  {
    id: 'atlassian', name: 'Atlassian', vendor: 'Atlassian', category: 'work', docs: 'https://developer.atlassian.com/cloud/rovo-mcp/',
    tools: ['searchJiraIssuesUsingJql', 'createJiraIssue', 'getConfluenceContent'], connection: oauthServer('https://mcp.atlassian.com/v2/mcp')
  },
  {
    id: 'figma', name: 'Figma', vendor: 'Figma', category: 'work', docs: 'https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/',
    tools: ['get_design_context', 'get_screenshot', 'get_metadata'], connection: { kind: 'documentation' }
  },
  {
    id: 'stripe', name: 'Stripe', vendor: 'Stripe', category: 'work', docs: 'https://docs.stripe.com/mcp',
    tools: ['stripe_api_search', 'stripe_api_read', 'stripe_api_details', 'stripe_api_write'], connection: oauthServer('https://mcp.stripe.com')
  },
  {
    id: 'resend', name: 'Resend', vendor: 'Resend', category: 'work', docs: 'https://github.com/resend/resend-mcp',
    tools: ['send-email', 'list-contacts', 'list-domains', 'create-broadcast'], connection: oauthServer('https://mcp.resend.com/mcp')
  },
  {
    id: 'vercel', name: 'Vercel', vendor: 'Vercel', category: 'data', docs: 'https://vercel.com/docs/agent-resources/vercel-mcp#client-identification-with-cimd',
    tools: ['list_projects', 'list_deployments', 'get_runtime_logs'],
    connection: {
      kind: 'oauth',
      fields: [{ id: 'clientId', label: 'mcp.oauthClientId', help: 'mcp.catalog.vercelClientHelp' },
        { ...callbackField, initial: callbackField.placeholder }],
      build: ({ clientId, callbackUrl }) => ({ url: 'https://mcp.vercel.com', oauth: { clientId, callbackUrl } })
    }
  },
  {
    id: 'cloudflare', name: 'Cloudflare', vendor: 'Cloudflare', category: 'data', docs: 'https://github.com/cloudflare/mcp',
    tools: ['search', 'docs', 'whoami', 'execute'], connection: oauthServer('https://mcp.cloudflare.com/mcp')
  },
  {
    id: 'netlify', name: 'Netlify', vendor: 'Netlify', category: 'data', docs: 'https://docs.netlify.com/build/build-with-ai/agent-setup-guides/agent-setup-overview/#connect-to-netlifys-remote-mcp-server',
    tools: ['netlify-project-services-reader', 'netlify-deploy-services-reader', 'netlify-deploy-services-updater'], connection: oauthServer('https://mcp.netlify.com/mcp')
  },
  {
    id: 'supabase', name: 'Supabase', vendor: 'Supabase', category: 'data', docs: 'https://supabase.com/docs/guides/ai-tools/mcp',
    tools: ['list_projects', 'execute_sql', 'query_logs', 'apply_migration'], connection: oauthServer('https://mcp.supabase.com/mcp')
  },
  {
    id: 'postgres', name: 'PostgreSQL', vendor: 'Bytebase', category: 'data', docs: 'https://dbhub.ai/config/command-line',
    tools: ['execute_sql', 'search_objects'],
    connection: {
      kind: 'stdio', fields: [postgresField],
      build: ({ dsn }) => ({ command: 'npx', args: dbhubArgs, env: { DSN: nativeConfigValue(dsn) } })
    }
  },
  {
    id: 'sqlite', name: 'SQLite', vendor: 'Bytebase', category: 'data', docs: 'https://dbhub.ai/config/command-line',
    tools: ['execute_sql', 'search_objects'],
    connection: {
      kind: 'stdio',
      fields: [{ id: 'dsn', label: 'mcp.catalog.connectionString', placeholder: 'sqlite:///path/to/app.db', help: 'mcp.catalog.sqliteHelp',
        validate: (value) => {
          // DBHub ignores SQLite query options. It decodes %3F within the path.
          const prefix = 'sqlite://'
          const path = value.slice(prefix.length)
          if (!value.startsWith(prefix) || !path || path === '/' || path.includes('?')) return 'mcp.catalog.invalidSqlite'
        } }],
      build: ({ dsn }) => ({ command: 'npx', args: [...dbhubArgs, '--dsn', dsn] })
    }
  },
  {
    id: 'mongodb', name: 'MongoDB', vendor: 'MongoDB', category: 'data', docs: 'https://github.com/mongodb-js/mongodb-mcp-server',
    tools: ['find', 'aggregate', 'list-collections', 'collection-schema'],
    connection: {
      kind: 'stdio',
      fields: [{ id: 'dsn', label: 'mcp.catalog.connectionString', placeholder: 'mongodb+srv://…', help: 'mcp.catalog.databaseSecretHelp', secret: true,
        validate: (value) => /^mongodb(?:\+srv)?:\/\/.+/.test(value) || ENV_REFERENCE.test(value) ? undefined : 'mcp.catalog.invalidMongo' }],
      build: ({ dsn }) => ({ command: 'npx', args: ['-y', 'mongodb-mcp-server@latest', '--readOnly'], env: { MDB_MCP_CONNECTION_STRING: nativeConfigValue(dsn) } })
    }
  },
  {
    id: 'aws-docs', name: 'AWS Docs', vendor: 'Amazon Web Services', category: 'data', docs: 'https://awslabs.github.io/mcp/servers/aws-documentation-mcp-server',
    tools: ['read_documentation', 'search_documentation', 'recommend'],
    connection: { kind: 'stdio', build: () => ({ command: 'uvx', args: ['awslabs.aws-documentation-mcp-server@latest'], env: { FASTMCP_LOG_LEVEL: 'ERROR' } }) }
  },
  {
    id: 'context7', name: 'Context7', vendor: 'Upstash', category: 'knowledge', docs: 'https://github.com/upstash/context7',
    tools: ['resolve-library-id', 'query-docs'],
    connection: {
      kind: 'http',
      fields: [{ id: 'key', label: 'mcp.catalog.apiKey', placeholder: 'ctx7sk-…', help: 'mcp.catalog.optionalKeyHelp', optional: true, secret: true }],
      build: ({ key }) => ({ url: 'https://mcp.context7.com/mcp', ...(key ? { headers: { Authorization: `Bearer ${nativeConfigValue(key)}` } } : {}) })
    }
  },
  {
    id: 'sequential-thinking', name: 'Sequential Thinking', vendor: 'Model Context Protocol', category: 'knowledge',
    docs: 'https://github.com/modelcontextprotocol/servers/tree/main/src/sequentialthinking',
    tools: ['sequentialthinking'], connection: npmServer('@modelcontextprotocol/server-sequential-thinking')
  },
  {
    id: 'huggingface', name: 'Hugging Face', vendor: 'Hugging Face', category: 'knowledge', docs: 'https://huggingface.co/docs/hub/agents-mcp',
    tools: ['hub_repo_search', 'hub_repo_details', 'hf_fs', 'hf_whoami'],
    connection: {
      kind: 'http',
      fields: [{ id: 'token', label: 'mcp.catalog.accessToken', placeholder: 'hf_…', help: 'mcp.catalog.optionalKeyHelp', optional: true, secret: true }],
      build: ({ token }) => ({ url: 'https://huggingface.co/mcp', ...(token ? { headers: { Authorization: `Bearer ${nativeConfigValue(token)}` } } : {}) })
    }
  }
] as const satisfies readonly McpPreset[]

export type McpPresetId = (typeof MCP_PRESETS)[number]['id']
export type CatalogPreset = McpPreset & { id: McpPresetId }

export function findMcpPreset(name: string): CatalogPreset | undefined {
  const normalize = (value: string) => mcpServerKey(value.toLowerCase().replaceAll(' ', '_'))
  const key = normalize(name)
  return MCP_PRESETS.find((preset: CatalogPreset) =>
    normalize(preset.id) === key || normalize(preset.name) === key || preset.aliases?.some((alias) => normalize(alias) === key)
  )
}

type PresetResult = { entry: McpServerEntry } | { error: MessageKey; field?: McpPresetField }

export function buildMcpPreset(preset: McpPreset, inputs: FieldValues): PresetResult {
  const connection = preset.connection
  if (connection.kind === 'documentation') return { error: 'mcp.catalog.docsOnly' }
  const values: FieldValues = {}
  for (const field of connection.fields ?? []) {
    const value = inputs[field.id]?.trim() || field.initial || ''
    if (!value && !field.optional) return { field, error: 'mcp.catalog.requiredField' }
    if (/[\u0000-\u001f\u007f]/.test(value)) return { field, error: 'mcp.catalog.singleLineField' }
    const issue = value ? field.validate?.(value) : undefined
    if (issue) return { field, error: issue }
    values[field.id] = value
  }
  const entry = connection.build(values)
  if (mcpServerIssues(preset.id, entry, 'global').length > 0) return { error: 'mcp.catalog.invalidPreset' }
  return { entry }
}
