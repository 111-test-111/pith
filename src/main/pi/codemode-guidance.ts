import { createCodemodeExtension, type ExtensionFactory, type ToolDefinition } from '@earendil-works/pi-coding-agent'
import { Type, type TObject, type TSchema } from 'typebox'

const DEFAULT_OUTPUT_TOKENS = 1500

// Supply Pi's native budget only to an execution copy. The SDK owns option
// validation, script errors, head/tail recovery, spill files and image blocks.
function executionSource(code: string): string {
  if (!code.trim() || code.split('\n', 1)[0].trimStart().startsWith('// @options:')) return code
  return `// @options: {"max_output_tokens": ${DEFAULT_OUTPUT_TOKENS}}\n${code}`
}

const DISCOVERY_GUIDANCE = `Pass the script in \`code\`. While MCP connects, await api(name) for a specific namespace or tool. A global search returns immediately. Use await searchTools(query, {limit: 4}) for ranked matches, await describeTool(name) for a full declaration and await describeNamespace(name) for server instructions. Prefer one script for large logs or multiple files. Before text(), select fields, matches with line numbers, counts and failures. Use store/load for intermediate results. Plain scripts default to ${DEFAULT_OUTPUT_TOKENS} output tokens. A first-line // @options: JSON directive uses Pi options instead.`

// Pi waits for namespaced MCP calls inside the script. The three shared
// resource helpers have no namespace and must exist when QuickJS takes its
// initial tool snapshot. Only scripts naming a helper need the earlier wait.
const RESOURCE_HELPER = /\b(?:list_mcp_resources|list_mcp_resource_templates|read_mcp_resource)\b/i
export function codemodeReach(input: Record<string, unknown>): 'all' | readonly string[] {
  return typeof input.code === 'string' && RESOURCE_HELPER.test(input.code) ? 'all' : []
}

const RESULT_GUIDANCE = `Result contracts: app read, bash/bash_task, browser_* and debug return {ok,isError,data,content,error?}; native mcp__* returns CallToolResult. Check every resolved result for isError/ok===false and every rejection: fulfilled alone is not success. SDK resource helpers return direct payloads and reject on failure, without ok/isError. Use discovered output schemas; never JSON.parse objects or Error.message.
models.classify()/generateImages() succeed with stopReason==='stop'; resolved provider failures carry errorMessage. Generated image blocks are in result.output. For a saved generation or edit use the direct image tool when available. Never repeat a generation through both paths.
Forward image blocks with image(block); text(result) dumps base64. Page read via data.nextOffset/nextByteOffset with data.version until eof; bash_task log uses UTF-8 byte cursors, separate from the output tail. Running commands remain pending. For debug recipes use help with topic=action; wait observes without repeating control.`

function withAppGuidance(description: string): string {
  const discovery = description.includes(DISCOVERY_GUIDANCE) ? '' : `${DISCOVERY_GUIDANCE}\n\n`
  return `${discovery}${description.includes('Result contracts: app read') ? '' : `${RESULT_GUIDANCE}\n\n`}${description}`
}

/** Keep complete contracts in Pi's callable registry for on-demand discovery.
 * Direct tools already declare their parameters as JSON Schema; repeating the
 * generated input/output TypeScript in each description inflates every request. */
export function createAppCodemodeExtension(planRestricted: () => boolean): ExtensionFactory {
  const upstream = createCodemodeExtension({ inlineBudget: 0 })
  return (api) => upstream(new Proxy(api, {
    get(target, property) {
      if (property === 'registerTool') {
        const register = target.registerTool.bind(target)
        return ((definition: ToolDefinition) => {
          if (definition.name !== 'codemode') return register(definition)
          const { properties } = definition.parameters as TObject
          const prepareLoadout = definition.prepareLoadout
          return register<TSchema>({
            ...definition,
            description: withAppGuidance(definition.description),
            parameters: Type.Object({
              description: Type.String({
                pattern: '\\S',
                description: 'A short, user-facing phrase describing what this script will do or why, in the language of the conversation.'
              }),
              ...properties
            }),
            // Pi's raw source grammar supports only one string argument.
            constrainedSampling: false,
            prepareArguments: (input) => {
              const args = definition.prepareArguments?.(input) ?? input
              // Validate the type before Pi can coerce a primitive to a string.
              if (typeof (args as { description?: unknown } | null)?.description !== 'string') {
                throw new Error('Provide `description` as a short string explaining what the codemode script will do.')
              }
              return args
            },
            execute: (id, input, signal, update, ctx) => {
              const args = input as { code: string }
              return definition.execute(id, { ...args, code: executionSource(args.code) }, signal, update, ctx)
            },
            reachesTools: codemodeReach,
            prepareLoadout: (loadout) => {
              // The SDK prepares the Normal selection before the Plan gate
              // removes codemode. Plan's admitted tools need direct declarations.
              if (planRestricted()) return
              const changes = prepareLoadout?.(loadout)
              return {
                ...changes,
                descriptions: {
                  codemode: withAppGuidance(changes?.descriptions?.codemode ?? definition.description)
                }
              }
            }
          })
        }) as typeof target.registerTool
      }
      const value = Reflect.get(target, property, target)
      return typeof value === 'function' ? value.bind(target) : value
    }
  }))
}
