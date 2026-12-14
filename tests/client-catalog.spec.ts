import { describe, expect, it } from 'vitest'
import { groupFor, loadLocalCatalog, modelFor } from '../src/client/catalog.ts'

describe('local DSH model catalog', () => {
  it('reads provider remote RPC envelopes and resolves active status', async () => {
    const remote: any = {
      llm: {
        listProviders: async () => ({ ok: true, value: [{ id: 'primary', name: 'Primary' }, { id: 'extra', name: 'Extra' }] }),
        listConfigurableProviders: async () => ({ ok: true, value: [
          { provider: 'primary', displayName: 'Primary', settingsNs: 'llm', settingsPath: [] },
          { provider: 'dormant', displayName: 'Dormant', settingsNs: 'llm', settingsPath: [] },
        ] }),
      },
    }
    const catalog = await loadLocalCatalog(remote)
    expect(catalog.providers).toMatchObject([
      { provider: 'primary', displayName: 'Primary', active: true },
      { provider: 'dormant', displayName: 'Dormant', active: false },
      { provider: 'extra', displayName: 'Extra', active: true },
    ])
    expect(groupFor(catalog, 'primary')).toBeUndefined()
    expect(modelFor(catalog, 'primary', 'm1')).toBeUndefined()
  })

  it('surfaces failed RPC envelopes without clearing saved configuration in callers', async () => {
    const remote: any = {
      llm: {
        listProviders: async () => ({ ok: false, error: { message: 'offline' } }),
        listConfigurableProviders: async () => ({ ok: true, value: [] }),
      },
    }
    await expect(loadLocalCatalog(remote)).rejects.toThrow('offline')
  })
})
