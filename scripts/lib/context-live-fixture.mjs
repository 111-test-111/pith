/** Shared only by the opt-in DeepSeek context checks. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getAgentDir } from '@earendil-works/pi-coding-agent'

const config = async name => JSON.parse(await readFile(join(getAgentDir(), name), 'utf8').catch(() => '{}'))
const auth = (await config('auth.json')).deepseek
const provider = (await config('models.json')).providers?.deepseek
export const apiKey = [process.env.DEEPSEEK_API_KEY, auth?.key, auth, provider?.apiKey]
  .find(value => typeof value === 'string' && /^sk-[a-zA-Z\d_-]{16,}$/.test(value))
if (!apiKey) {
  console.log('SKIP no configured direct DeepSeek API key')
  process.exit(0)
}
export const { stream } = await import(new URL('./api/openai-completions.js', import.meta.resolve('@earendil-works/pi-ai')))
export const model = { id: 'deepseek-flash', name: 'DeepSeek Flash', provider: 'deepseek', api: 'openai-completions',
  baseUrl: 'https://api.deepseek.com', input: ['text'], reasoning: false, contextWindow: 65536, maxTokens: 512,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }
