import type { ClientRemote, LlmConfigurableProvider, LlmProviderInfo } from '@deepseek-ai/dsh-api-remotes/client'

export interface CatalogProvider {
  provider: string
  displayName: string
  active: boolean
  declared?: boolean
}

export interface CatalogEffort { id: string; name: string; description?: string }
export interface CatalogModel {
  id: string
  name: string
  description?: string
  reasoning?: { efforts: CatalogEffort[]; defaultEffort?: string }
}
export interface CatalogGroup { id: string; name: string; models: CatalogModel[] }
export interface CatalogFailure { id: string; name: string; message: string }
export interface LocalCatalog { providers: CatalogProvider[]; groups: CatalogGroup[]; failures: CatalogFailure[] }

export async function loadLocalCatalog(remote: ClientRemote): Promise<LocalCatalog> {
  const [providersResult, configurableResult] = await Promise.all([
    remote.llm.listProviders(),
    remote.llm.listConfigurableProviders(),
  ])
  if (!providersResult.ok) throw new Error(providersResult.error.message ?? 'llm.listProviders failed')
  if (!configurableResult.ok) throw new Error(configurableResult.error.message ?? 'llm.listConfigurableProviders failed')
  const activeIds = new Set(providersResult.value.map((provider: LlmProviderInfo) => provider.id))
  const seen = new Set<string>()
  const providers: CatalogProvider[] = configurableResult.value.map((provider: LlmConfigurableProvider) => {
    seen.add(provider.provider)
    return {
      provider: provider.provider,
      displayName: provider.displayName,
      active: activeIds.has(provider.provider),
      ...(provider.declared === undefined ? {} : { declared: provider.declared }),
    }
  })
  for (const provider of providersResult.value) {
    if (seen.has(provider.id)) continue
    providers.push({
      provider: provider.id,
      displayName: provider.name,
      active: true,
    })
  }
  return { providers, groups: [], failures: [] }
}

export function groupFor(catalog: LocalCatalog | undefined, provider: string): CatalogGroup | undefined {
  return catalog?.groups.find((group) => group.id === provider)
}

export function modelFor(catalog: LocalCatalog | undefined, provider: string, model: string): CatalogModel | undefined {
  return groupFor(catalog, provider)?.models.find((candidate) => candidate.id === model)
}
