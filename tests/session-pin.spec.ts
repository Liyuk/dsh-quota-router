import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../src/config.ts'
import { createFingerprint } from '../src/fingerprint.ts'
import { apply } from '../src/index.ts'

type Handler = (...args: any[]) => any

function createHarness(config: any) {
  const handlers = new Map<string, Handler>()
  const ctx: any = {
    settings: {
      register: () => ({ get: () => config }),
      describe: () => [{ ns: 'quota-router', value: config, user: config }],
    },
    llm: {
      listProviders: () => [
        { id: 'free-best-router' },
        { id: 'sub-p' },
      ],
      resolveModelInfo: async () => ({}),
      resolveCallConfig: async (value: any) => value,
    },
    logger: {
      info: () => {},
      warn: () => {},
    },
    inject: () => {},
    on: (event: string, handler: Handler) => {
      handlers.set(event, handler)
      return () => handlers.delete(event)
    },
    tools: { register: () => () => {} },
  }
  let requestConfig: any
  const agent: any = {
    id: 'agent-1',
    ctx,
    session: {
      id: 'session-abc-123',
      header: { origin: 'main' },
      requestHeader: () => (requestConfig === undefined ? undefined : { config: requestConfig }),
      append: (_type: string, payload: any) => { requestConfig = payload.header.config },
    },
  }
  return { ctx, handlers, agent }
}

async function flushed(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 20))
}

async function startTurn(harness: ReturnType<typeof createHarness>, turn: number, text: string): Promise<void> {
  const messages = [{ source: { kind: 'user' }, content: [{ type: 'text', text }] }]
  await harness.handlers.get('agent/pre-step')!(
    { agent: harness.agent, turn, messages },
    async () => ({ kind: 'enter', messages }),
  )
}

describe('session-pin request header forwarding', () => {
  it('defaults sessionPinHeader to x-free-router-session for free-best-router and validates header names', () => {
    const resolved = resolveConfig({
      sources: [
        { id: 'free-pool', provider: 'free-best-router', tier: 'free', priority: 1 },
        { id: 'sub-pool', provider: 'sub-p', tier: 'subscription', priority: 2 },
        { id: 'custom-pool', provider: 'sub-p', tier: 'subscription', priority: 3, sessionPinHeader: 'X-Custom-Pin' },
        { id: 'opt-out', provider: 'free-best-router', tier: 'free', priority: 4, sessionPinHeader: '' },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['code'],
          modelBySource: { 'free-pool': 'auto', 'sub-pool': 'm2', 'custom-pool': 'm3', 'opt-out': 'auto' },
        },
      ],
    })
    expect(resolved.sources[0]?.sessionPinHeader).toBe('x-free-router-session')
    expect(resolved.sources[1]?.sessionPinHeader).toBeUndefined()
    expect(resolved.sources[2]?.sessionPinHeader).toBe('x-custom-pin')
    expect(resolved.sources[3]?.sessionPinHeader).toBeUndefined()

    expect(() => resolveConfig({
      sources: [{ id: 'bad', provider: 'sub-p', tier: 'free', priority: 1, sessionPinHeader: 'bad header!' }],
      profiles: [{ id: 'p', keywords: ['x'], modelBySource: { bad: 'm' } }],
    })).toThrow('sessionPinHeader')
  })

  it('forwards x-free-router-session on free-best-router for sticky profiles and skips auxiliary purpose', async () => {
    const harness = createHarness({
      sessionCacheAffinity: true,
      sources: [
        { id: 'free-pool', provider: 'free-best-router', tier: 'free', priority: 1 },
      ],
      profiles: [
        { id: 'coding', keywords: ['code'], modelBySource: { 'free-pool': 'auto' } },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'write code')

    const headerHandler = harness.handlers.get('llm-pi-ai/request-headers')!
    expect(headerHandler).toBeTypeOf('function')

    const headers = headerHandler(
      { provider: 'free-best-router', model: 'auto', sessionId: 'session-abc-123' },
      () => new Headers(),
    ) as Headers
    expect(headers.get('x-free-router-session')).toBe('session-abc-123')

    // Auxiliary purpose requests must NOT get the session-pinning header
    const auxHeaders = headerHandler(
      { provider: 'free-best-router', model: 'auto', sessionId: 'session-abc-123', purpose: 'title' },
      () => new Headers(),
    ) as Headers
    expect(auxHeaders.has('x-free-router-session')).toBe(false)

    // Existing user-set header must be preserved
    const preset = new Headers({ 'x-free-router-session': 'user-override' })
    const preserved = headerHandler(
      { provider: 'free-best-router', model: 'auto', sessionId: 'session-abc-123' },
      () => preset,
    ) as Headers
    expect(preserved.get('x-free-router-session')).toBe('user-override')

    // Mismatched provider/model must NOT get the header
    const otherModel = headerHandler(
      { provider: 'free-best-router', model: 'other-model', sessionId: 'session-abc-123' },
      () => new Headers(),
    ) as Headers
    expect(otherModel.has('x-free-router-session')).toBe(false)

    dispose()
  })

  it('skips forwarding when sticky is false or sessionPinHeader is opted out with ""', async () => {
    const harness = createHarness({
      sessionCacheAffinity: true,
      sources: [
        { id: 'free-pool', provider: 'free-best-router', tier: 'free', priority: 1 },
        { id: 'opt-out', provider: 'free-best-router', tier: 'free', priority: 2, sessionPinHeader: '' },
      ],
      profiles: [
        { id: 'quick', keywords: ['quick'], sticky: false, modelBySource: { 'free-pool': 'auto' } },
        { id: 'opted-out', keywords: ['optout'], modelBySource: { 'opt-out': 'auto' } },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()

    const headerHandler = harness.handlers.get('llm-pi-ai/request-headers')!

    // sticky: false -> no header
    await startTurn(harness, 1, 'quick question')
    const h1 = headerHandler(
      { provider: 'free-best-router', model: 'auto', sessionId: 'session-abc-123' },
      () => new Headers(),
    ) as Headers
    expect(h1.has('x-free-router-session')).toBe(false)

    // sessionPinHeader: '' -> no header
    await startTurn(harness, 2, 'optout question')
    const h2 = headerHandler(
      { provider: 'free-best-router', model: 'auto', sessionId: 'session-abc-123' },
      () => new Headers(),
    ) as Headers
    expect(h2.has('x-free-router-session')).toBe(false)

    dispose()
  })

  it('supports custom sessionPinHeader and fingerprints non-conforming sessionId', async () => {
    const weirdSessionId = 'session with spaces & unicode 🚀'
    const harness = createHarness({
      sessionCacheAffinity: true,
      sources: [
        { id: 'sub-pool', provider: 'sub-p', tier: 'subscription', priority: 1, sessionPinHeader: 'X-My-Session' },
      ],
      profiles: [
        { id: 'coding', keywords: ['code'], modelBySource: { 'sub-pool': 'm2' } },
      ],
    })
    harness.agent.session.id = weirdSessionId
    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'write code')

    const headerHandler = harness.handlers.get('llm-pi-ai/request-headers')!
    const headers = headerHandler(
      { provider: 'sub-p', model: 'm2', sessionId: weirdSessionId },
      () => new Headers(),
    ) as Headers
    expect(headers.get('x-my-session')).toBe(createFingerprint(weirdSessionId).slice(0, 64))

    dispose()
  })
})
