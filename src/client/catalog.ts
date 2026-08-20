import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'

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

export async function loadLocalCatalog(connection: ConnectionHandle): Promise<LocalCatalog> {
  const providers = (await connection.api.llm.providers({})).result
  if (!providers.ok) throw new Error(providers.error?.message ?? 'llm.providers failed')
  const models = (await connection.api.llm.models({})).result
  if (!models.ok) throw new Error(models.error?.message ?? 'llm.models failed')
  return {
    providers: (providers.value.providers as Array<CatalogProvider>).map((provider: CatalogProvider) => ({
      provider: provider.provider,
      displayName: provider.displayName,
      active: provider.active,
      ...(provider.declared === undefined ? {} : { declared: provider.declared }),
    })),
    groups: (models.value.groups as Array<CatalogGroup>).map((group: CatalogGroup) => ({
      id: group.id,
      name: group.name,
      models: group.models.map((model: CatalogModel) => ({
        id: model.id,
        name: model.name,
        ...(model.description === undefined ? {} : { description: model.description }),
        ...(model.reasoning === undefined ? {} : { reasoning: {
          efforts: model.reasoning.efforts.map((effort: CatalogEffort) => ({ id: effort.id, name: effort.name, ...(effort.description === undefined ? {} : { description: effort.description }) })),
          ...(model.reasoning.defaultEffort === undefined ? {} : { defaultEffort: model.reasoning.defaultEffort }),
        } }),
      })),
    })),
    failures: (models.value.failures as Array<CatalogFailure>).map((failure: CatalogFailure) => ({ id: failure.id, name: failure.name, message: failure.message })),
  }
}

export function groupFor(catalog: LocalCatalog | undefined, provider: string): CatalogGroup | undefined {
  return catalog?.groups.find((group) => group.id === provider)
}

export function modelFor(catalog: LocalCatalog | undefined, provider: string, model: string): CatalogModel | undefined {
  return groupFor(catalog, provider)?.models.find((candidate) => candidate.id === model)
}
