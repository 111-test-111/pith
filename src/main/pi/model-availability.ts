import type { ModelRuntime } from '@earendil-works/pi-coding-agent'
import { retiredModel } from '../../shared/model-availability'

/** Filter the app's runtime at lookup time so refresh, session restore and
 * codemode use the same catalog. Leave the SDK and shared Pi profile intact. */
export function applyModelAvailability(runtime: ModelRuntime): void {
  const allowed = (model: { provider: string; id: string; type?: string }) =>
    !retiredModel(model.provider, model.id, model.type)
  const models = runtime.getModels.bind(runtime)
  const available = runtime.getAvailable.bind(runtime)
  const snapshot = runtime.getAvailableSnapshot.bind(runtime)
  const lookup = runtime.getModel.bind(runtime)
  const physical = runtime.getPhysicalModel.bind(runtime)
  runtime.getModels = provider => models(provider).filter(allowed)
  runtime.getAvailable = async (...args) => (await available(...args)).filter(allowed)
  runtime.getAvailableSnapshot = () => snapshot().filter(allowed)
  runtime.getModel = (provider, id) => retiredModel(provider, id) ? undefined : lookup(provider, id)
  runtime.getPhysicalModel = (provider, id) => retiredModel(provider, id) ? undefined : physical(provider, id)

  const typed = runtime.getModelsOfType.bind(runtime)
  const typedAvailable = runtime.getAvailableOfType.bind(runtime)
  const typedLookup = runtime.getModelOfType.bind(runtime)
  runtime.getModelsOfType = (type, provider) => typed(type, provider).filter(allowed)
  runtime.getAvailableOfType = async (type, provider, options) => (await typedAvailable(type, provider, options)).filter(allowed)
  runtime.getModelOfType = (type, provider, id) => retiredModel(provider, id, type) ? undefined : typedLookup(type, provider, id)
  const all = runtime.getAllModels.bind(runtime)
  const allAvailable = runtime.getAllAvailable.bind(runtime)
  runtime.getAllModels = provider => all(provider).filter(allowed)
  runtime.getAllAvailable = async (...args) => (await allAvailable(...args)).filter(allowed)

  // Omit the classifier-only provider unless it also supplies a usable model.
  const providers = runtime.getProviders.bind(runtime)
  runtime.getProviders = () => providers().filter(p => p.id !== 'typesafe' || runtime.getAllModels(p.id).length > 0)
}
