import type { ModelRuntime } from '@earendil-works/pi-coding-agent'
import type { RoomBotPresetId, RoomModel } from '../../../shared/rooms'
import { canonicalPiProvider } from '../../../shared/pi-provider'
import { preferredRoomPresetModel } from './model-policy'

type PhysicalModel = NonNullable<ReturnType<ModelRuntime['getPhysicalModel']>>

/** Rooms share configured credentials without calling extension-installed routers or transports. */
export function resolveRoomModel(runtime: ModelRuntime, provider: string, id: string): PhysicalModel | undefined {
  if (runtime.getRegisteredProviderConfig(provider) || runtime.getRegisteredNativeProvider(provider)) return undefined
  const model = runtime.getPhysicalModel(provider, id)
  return model?.input.includes('text') && runtime.hasConfiguredAuth(model.provider) ? model : undefined
}

export function selectAutomaticRoomModel(runtime: ModelRuntime, presetId: RoomBotPresetId | undefined,
  fallback: RoomModel | null, hidden?: ReadonlySet<string>): PhysicalModel | undefined {
  const candidates = runtime.getAvailableSnapshot().flatMap(candidate => {
    if (hidden?.has(`${candidate.provider}/${candidate.id}`)) return []
    const physical = resolveRoomModel(runtime, candidate.provider, candidate.id)
    return physical ? [physical] : []
  })
  const preferred = presetId ? preferredRoomPresetModel(presetId, candidates) : null
  return preferred ?? (fallback && resolveRoomModel(runtime, canonicalPiProvider(fallback.providerId), fallback.id)) ?? candidates[0]
}
