import { describe, expect, it } from 'vitest'
import { groupFor, loadLocalCatalog, modelFor } from '../src/client/catalog.ts'

describe('local DSH model catalog', () => {
  it('reads provider/model RPC envelopes and scopes models and efforts by provider', async () => {
    const connection: any = {
      api: {
        llm: {
          providers: async (payload: object) => {
            expect(payload).toEqual({})
            return { result: { ok: true, value: { providers: [
              { provider: 'primary', displayName: 'Primary', settingsNs: 'llm', settingsPath: [], active: true },
              { provider: 'dormant', displayName: 'Dormant', settingsNs: 'llm', settingsPath: [], active: false },
            ] } } }
          },
          models: async (payload: object) => {
            expect(payload).toEqual({})
            return { result: { ok: true, value: { groups: [{
              id: 'primary', name: 'Primary', models: [{ id: 'm1', name: 'Model One', reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'high' } }],
            }], failures: [{ id: 'broken', name: 'Broken', message: 'catalog unavailable' }] } } }
          },
        },
      },
    }
    const catalog = await loadLocalCatalog(connection)
    expect(catalog.providers).toMatchObject([{ provider: 'primary', active: true }, { provider: 'dormant', active: false }])
    expect(groupFor(catalog, 'primary')?.models.map((model) => model.id)).toEqual(['m1'])
    expect(modelFor(catalog, 'primary', 'm1')?.reasoning?.efforts.map((effort) => effort.id)).toEqual(['low', 'high'])
    expect(groupFor(catalog, 'dormant')).toBeUndefined()
    expect(catalog.failures).toEqual([{ id: 'broken', name: 'Broken', message: 'catalog unavailable' }])
  })

  it('surfaces failed RPC envelopes without clearing saved configuration in callers', async () => {
    const connection: any = { api: { llm: { providers: async () => ({ result: { ok: false, error: { message: 'offline' } } }), models: async () => { throw new Error('must not be called') } } } }
    await expect(loadLocalCatalog(connection)).rejects.toThrow('offline')
  })
})
