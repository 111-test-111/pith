import { createCodemodeExtension, type ExtensionFactory, type ToolDefinition } from '@earendil-works/pi-coding-agent'

const DISCOVERY_GUIDANCE = `While MCP connects, await searchTools before inspecting ALL_TOOLS. Keep search limits small (e.g. 4) and avoid printing catalogs or bulk declarations. Use describeTool for the full input/output declaration string before unfamiliar calls or reading their results. Use describeNamespace for server instructions. Test presence with \`"name" in tools\` or \`"name" in models\`. Accessing a missing member throws.`

const RESULT_GUIDANCE = `Result contracts: app read, bash/bash_task, browser_* and debug return {ok,isError,data,content,error?}; native mcp__* returns CallToolResult. Check every resolved result for isError/ok===false and every rejection: fulfilled alone is not success. SDK resource helpers return direct payloads and reject on failure, without ok/isError. Use discovered output schemas; never JSON.parse objects or Error.message.
models.classify()/generateImages() succeed with stopReason==='stop'; resolved provider failures carry errorMessage. Generated image blocks are in result.output.
Forward image blocks with image(block); text(result) dumps base64. Page read via data.nextOffset/nextByteOffset with data.version until eof; bash_task log uses UTF-8 byte cursors, separate from the output tail. Running commands remain pending. For debug recipes use help with topic=action; wait observes without repeating control.`

function withDiscoveryGuidance(description: string): string {
  // Pi 1.0 owns the compact runtime text and its model/image API references.
  // Keep it verbatim; append only the app's discovery and result contracts.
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
          const prepareLoadout = definition.prepareLoadout
          return register({
            ...definition,
            description: withDiscoveryGuidance(definition.description),
            reachesTools: (input) => {
              const reach = definition.reachesTools?.(input) ?? []
              return reach !== 'all' && reach.some(name => ['list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource'].includes(name))
                ? 'all' : reach
            },
            prepareLoadout: (loadout) => {
              // The SDK prepares the Normal selection before the Plan gate
              // removes codemode. Plan's admitted tools need direct declarations.
              if (planRestricted()) return
              const changes = prepareLoadout?.(loadout)
              return {
                ...changes,
                descriptions: {
                  codemode: withDiscoveryGuidance(changes?.descriptions?.codemode ?? definition.description)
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
