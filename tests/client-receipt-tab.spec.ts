import { describe, expect, it } from 'vitest'
import { apply } from '../src/client/index.tsx'

const emptyEnvelope = { result: { ok: true, value: { providers: [], groups: [], failures: [] } } }

describe('Route Receipt conversation tab registration', () => {
  it('adds a session-scoped conversation view without replacing Settings', () => {
    const registrations: Array<{ entry: any; component: unknown }> = []
    const ctx: any = {
      get: () => ({ api: { llm: { providers: async () => emptyEnvelope, models: async () => emptyEnvelope } } }),
      remote: { $on: () => () => {} },
      on: () => () => {},
      effect: (callback: () => unknown) => { callback(); return () => {} },
      slots: {
        inject: (_name: string, callback: () => unknown) => callback(),
        register: (entry: any, component: unknown) => { registrations.push({ entry, component }); return () => {} },
      },
    }
    apply(ctx)
    expect(registrations.map(({ entry }) => ({ name: entry.name, id: entry.id, order: entry.order, label: entry.label }))).toEqual([
      { name: 'settings.section', id: 'quota-router', order: 45, label: 'Quota Router' },
      { name: 'conversation.view', id: 'quota-router-receipt', order: 20, label: 'Route Receipt' },
    ])
    const receipt = registrations[1]!.entry
    const injected = receipt.inject('session-a')
    expect(injected.store.getSnapshot()).toEqual({ status: 'loading' })
    injected.store.dispose()
  })
})
