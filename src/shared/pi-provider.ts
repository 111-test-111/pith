/** Pi 1.1 renamed the provider. Its Azure Responses API protocol keeps its original name. */
export const legacyAzureProvider = 'azure-openai-responses'

export function canonicalPiProvider(id: string): string {
  return id === legacyAzureProvider ? 'azure' : id
}

export function canonicalPiModelSpec(spec: string): string {
  return spec.startsWith(legacyAzureProvider + '/') ? 'azure' + spec.slice(legacyAzureProvider.length) : spec
}
