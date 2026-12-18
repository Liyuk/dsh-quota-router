import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../src/index.ts'

type Handler = (...args: any[]) => any

type HarnessOptions = {
  resolveModelInfo?: (provider: string, model: string) => Promise<unknown>
}

function createHarness(config: any, options: HarnessOptions = {}) {
  const handlers = new Map<string, Handler>()
  const watchers = new Set<(next: any, previous: any) => void | Promise<void>>()
  let tool: any
  let registeredNs: any
  let currentConfig = config
  const ctx: any = {
    settings: {
      register: (namespace: any) => {
        registeredNs = namespace
        return {
          get: () => currentConfig,
          watch: (listener: (next: any, previous: any) => void | Promise<void>) => {
            watchers.add(listener)
            return () => watchers.delete(listener)
          },
        }
      },
      describe: () => [{ ns: registeredNs, value: currentConfig, user: currentConfig }],
    },
    llm: {
      listProviders: () => [{ id: 'opencode' }, { id: 'opencode-go' }, { id: 'token-share' }, { id: 'starchasing' }],
      resolveModelInfo: async (provider: string, model: string) => options.resolveModelInfo?.(provider, model) ?? {},
      resolveCallConfig: async (value: any) => value,
    },
    logger: { info: () => {}, warn: () => {} },
    inject: () => {},
    on: (event: string, handler: Handler) => { handlers.set(event, handler); return () => handlers.delete(event) },
    tools: { register: (value: any) => { tool = value; return () => { tool = undefined } } },
  }
  let requestConfig: any
  const agent: any = {
    id: 'agent-1', ctx,
    session: {
      id: 'session-1',
      header: { origin: 'main' },
      requestHeader: () => requestConfig === undefined ? undefined : { config: requestConfig },
      append: (_type: string, payload: any) => { requestConfig = payload.header.config },
    },
  }
  return {
    ctx,
    handlers,
    agent,
    get requestConfig() { return requestConfig },
    get tool() { return tool },
    async setConfig(next: any): Promise<void> {
      const previous = currentConfig
      currentConfig = next
      for (const listener of watchers) await listener(next, previous)
    },
  }
}

async function flushed(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 20))
}

async function startTurn(harness: ReturnType<typeof createHarness>, turn: number, text: string): Promise<void> {
  const messages = [{ source: { kind: 'user' }, content: [{ type: 'text', text }] }]
  await harness.handlers.get('agent/pre-step')!({
    agent: harness.agent,
    turn,
    messages,
  }, async () => ({ kind: 'enter', messages }))
}

const sourceChain = {
  sources: [
    { id: 'opencode-go', provider: 'opencode-go', tier: 'subscription', priority: 1 },
    { id: 'token-share', provider: 'token-share', tier: 'unlimited', priority: 2 },
    { id: 'starchasing', provider: 'starchasing', tier: 'paid', priority: 3, autoEligible: false },
  ],
}

describe('DSH event integration', () => {
  it('writes a validated initial source, retains profile identity, and retries on its exact chain', async () => {
    const harness = createHarness({
      ...sourceChain,
      profiles: [
        { id: 'hard-coding', keywords: ['deadlock'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-terra', starchasing: 'gpt-5.6-terra' } },
        { id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna', starchasing: 'gpt-5.6-terra' } },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'Please diagnose this deadlock')
    expect(harness.requestConfig).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })
    expect(await harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 1 }, async () => ({ provider: 'wrong', model: 'wrong' }))).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })

    const retry = await harness.handlers.get('agent/request-error')!({
      agent: harness.agent, turn: 1, provider: 'opencode-go', failure: {
        code: 'INVALID_REQUEST',
        status: 400,
        message: 'Error from provider (Console Go): No allowed providers are available for the selected model. provider.only permits only tencent.',
      },
    }, () => ({ kind: 'pass' }))
    expect(retry).toEqual({ kind: 'retry' })
    expect(harness.requestConfig).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-terra' })
    expect(await harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 1 }, async () => ({ provider: 'wrong', model: 'wrong' }))).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-terra' })
    expect(harness.tool.name).toBe('quota_router_status')
    expect(harness.tool.output.schema).toEqual({ type: 'object' })
    expect(harness.tool.output.render({}, { ok: true })).toEqual([{ type: 'text', text: '{"ok":true}' }])
    const status = await harness.tool.execute({})
    expect(status.ledger.receipts.receipts).toHaveLength(3)
    expect(status.ledger.receipts.receipts.map((receipt: any) => receipt.type)).toEqual(['selected', 'cooldown', 'fallback'])
    expect(status.ledger.receipts.receipts.every((receipt: any) => typeof receipt.routeDecisionFingerprint === 'string' && receipt.routeDecisionFingerprint.length === 64)).toBe(true)
    dispose()
  })

  it('routes interleaved coding and hard-coding turns to distinct fallbacks after their shared primary fails', async () => {
    const harness = createHarness({
      ...sourceChain,
      profiles: [
        { id: 'hard-coding', keywords: ['deadlock'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-terra' } },
        { id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' } },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()
    await startTurn(harness, 1, 'fix this bug')
    await startTurn(harness, 2, 'diagnose the deadlock')
    const request = harness.handlers.get('agent/request')!
    expect(await request({ agent: harness.agent, turn: 1 }, async () => ({ provider: 'default', model: 'default' }))).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })
    expect(await request({ agent: harness.agent, turn: 2 }, async () => ({ provider: 'default', model: 'default' }))).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })

    const failure = harness.handlers.get('agent/request-error')!
    expect(await failure({ agent: harness.agent, turn: 1, provider: 'opencode-go', failure: { code: 'QUOTA' } }, () => undefined)).toEqual({ kind: 'retry' })
    expect(await failure({ agent: harness.agent, turn: 2, provider: 'opencode-go', failure: { code: 'QUOTA' } }, () => undefined)).toEqual({ kind: 'retry' })
    expect(await request({ agent: harness.agent, turn: 1 }, async () => ({ provider: 'default', model: 'default' }))).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-luna' })
    expect(await request({ agent: harness.agent, turn: 2 }, async () => ({ provider: 'default', model: 'default' }))).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-terra' })
    dispose()
  })

  it('installs DSH model selection in a matching subagent before its first request', async () => {
    const harness = createHarness({
      ...sourceChain,
      profiles: [{ id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' } }],
    })
    const subagentHandlers = new Map<string, Handler>()
    harness.agent.session.header.origin = 'subagent'
    harness.agent.ctx = {
      on: (event: string, handler: Handler) => { subagentHandlers.set(event, handler); return () => subagentHandlers.delete(event) },
    }
    const dispose = apply(harness.ctx, {})
    await flushed()
    await startTurn(harness, 1, 'fix this bug')
    expect(subagentHandlers.has('agent/pre-step')).toBe(true)
    dispose()
  })

  it('waits for asynchronous native validation instead of dropping the first matching request', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const harness = createHarness({
      ...sourceChain,
      profiles: [{ id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' } }],
    }, { resolveModelInfo: async () => { await gate; return {} } })
    const dispose = apply(harness.ctx, {})
    const started = startTurn(harness, 1, 'fix this bug')
    expect(harness.requestConfig).toBeUndefined()
    release()
    await started

    const request = harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 1 }, async () => ({ provider: 'default', model: 'default' }))
    expect(await request).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })
    expect(harness.requestConfig).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })
    dispose()
  })

  it('does not delay unmatched turns while native route validation is pending', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const harness = createHarness({
      ...sourceChain,
      profiles: [{ id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' } }],
    }, { resolveModelInfo: async () => { await gate; return {} } })
    const dispose = apply(harness.ctx, {})
    await startTurn(harness, 1, 'write a poem')
    expect(await harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 1 }, async () => ({ provider: 'default', model: 'default' }))).toEqual({ provider: 'default', model: 'default' })
    release()
    await flushed()
    dispose()
  })

  it('keeps fallback decisions scoped to the failing turn', async () => {
    const harness = createHarness({
      ...sourceChain,
      profiles: [
        { id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' } },
        { id: 'planning', keywords: ['plan'], modelBySource: { 'opencode-go': 'deepseek-v4-flash', 'token-share': 'gpt-5.6-terra' } },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()
    await startTurn(harness, 1, 'fix a bug')
    await harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 1 }, async () => ({ provider: 'default', model: 'default' }))
    await startTurn(harness, 2, 'plan this change')
    await harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 2 }, async () => ({ provider: 'default', model: 'default' }))

    expect(await harness.handlers.get('agent/request-error')!({ agent: harness.agent, turn: 1, provider: 'opencode-go', failure: { code: 'QUOTA' } }, () => undefined)).toEqual({ kind: 'retry' })
    expect(await harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 1 }, async () => ({ provider: 'default', model: 'default' }))).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-luna' })
    expect(await harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 2 }, async () => ({ provider: 'default', model: 'default' }))).toMatchObject({ provider: 'opencode-go', model: 'deepseek-v4-flash' })
    dispose()
  })

  it('skips an unavailable candidate slot and selects the next independently validated route', async () => {
    let validations = 0
    const harness = createHarness({
      sources: [
        { id: 'first', provider: 'opencode-go', tier: 'subscription', priority: 1 },
        { id: 'second', provider: 'opencode-go', tier: 'unlimited', priority: 2 },
      ],
      profiles: [{ id: 'coding', keywords: ['bug'], modelBySource: { first: 'mimo-v2.5', second: 'mimo-v2.5-alt' } }],
    }, {
      resolveModelInfo: async () => {
        validations += 1
        if (validations === 1) throw new Error('first slot unavailable')
        return {}
      },
    })
    const dispose = apply(harness.ctx, {})
    await flushed()
    await startTurn(harness, 1, 'fix this bug')
    const status = await harness.tool.execute({})
    expect(status.ledger.entries.at(-1)).toMatchObject({ candidateIndex: 1, sourceTier: 'unlimited' })
    dispose()
  })

  it('defers transient fallback until threshold, records cooldowns, and treats HTTP 429 as transient', async () => {
    const harness = createHarness({
      ...sourceChain,
      transientFailureThreshold: 2,
      cooldownMs: 60_000,
      profiles: [{ id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' } }],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()
    await startTurn(harness, 1, 'fix this bug')
    await harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 1 }, async () => ({ provider: 'default', model: 'default' }))
    expect(await harness.handlers.get('agent/request-error')!({ agent: harness.agent, turn: 1, provider: 'opencode-go', failure: { status: 429 } }, () => ({ kind: 'pass' }))).toEqual({ kind: 'pass' })
    expect(await harness.handlers.get('agent/request-error')!({ agent: harness.agent, turn: 1, provider: 'opencode-go', failure: { status: 429 } }, () => ({ kind: 'pass' }))).toEqual({ kind: 'retry' })
    expect(harness.requestConfig).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-luna' })
    const status = await harness.tool.execute({})
    expect(status.cooldowns).toHaveLength(1)
    expect(status.ledger.cooldowns.at(-1)).toMatchObject({ state: 'opened' })
    expect(status.ledger.receipts.receipts.map((receipt: any) => receipt.eventType)).toEqual(['selected', 'retried', 'cooldown', 'fallback'])
    dispose()
  })

  it('accumulates transient failures by route across turns before opening cooldown', async () => {
    const harness = createHarness({
      ...sourceChain,
      transientFailureThreshold: 2,
      cooldownMs: 60_000,
      profiles: [{ id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' } }],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()
    await startTurn(harness, 1, 'fix this bug')
    expect(await harness.handlers.get('agent/request-error')!({ agent: harness.agent, turn: 1, provider: 'opencode-go', failure: { code: 'TIMEOUT' } }, () => ({ kind: 'pass' }))).toEqual({ kind: 'pass' })
    await startTurn(harness, 2, 'fix this bug')
    expect(await harness.handlers.get('agent/request-error')!({ agent: harness.agent, turn: 2, provider: 'opencode-go', failure: { code: 'TIMEOUT' } }, () => ({ kind: 'pass' }))).toEqual({ kind: 'retry' })
    expect(harness.requestConfig).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-luna' })
    dispose()
  })

  it('records each repeated transient retry and usage-only stream chunks', async () => {
    const harness = createHarness({
      ...sourceChain,
      transientFailureThreshold: 3,
      profiles: [{ id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' } }],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()
    await startTurn(harness, 1, 'fix this bug')
    const failure = harness.handlers.get('agent/request-error')!
    expect(await failure({ agent: harness.agent, turn: 1, provider: 'opencode-go', failure: { code: 'TIMEOUT' } }, () => ({ kind: 'pass' }))).toEqual({ kind: 'pass' })
    expect(await failure({ agent: harness.agent, turn: 1, provider: 'opencode-go', failure: { code: 'TIMEOUT' } }, () => ({ kind: 'pass' }))).toEqual({ kind: 'pass' })
    harness.handlers.get('session/event')!({ id: 'session-1' }, { seq: 20, type: 'assistant/chunk', data: { turn: 1, step: 0, chunk: { type: 'usage', usage: { inputTokens: 7, outputTokens: 1 } } } })
    harness.handlers.get('session/event')!({ id: 'session-1' }, { seq: 21, type: 'assistant/message', data: { turn: 1, step: 0, message: { id: 'm1' }, usage: { inputTokens: 7, outputTokens: 1 } } })
    const status = await harness.tool.execute({})
    expect(status.ledger.receipts.receipts.filter((receipt: any) => receipt.eventType === 'retried')).toHaveLength(2)
    expect(status.ledger.byTier.subscription).toMatchObject({ inputTokens: 7, outputTokens: 1 })
    dispose()
  })

  it('attributes usage to the exact turn route and preserves history when live settings change', async () => {
    const initial = {
      ...sourceChain,
      ledgerLimit: 2,
      profiles: [{ id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': { model: 'mimo-v2.5', reasoningEffort: 'high' }, 'token-share': 'gpt-5.6-luna' } }],
    }
    const harness = createHarness(initial)
    const dispose = apply(harness.ctx, {})
    await flushed()
    await startTurn(harness, 1, 'fix this bug')
    expect(await harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 1 }, async () => ({ provider: 'default', model: 'default' }))).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5', reasoningEffort: 'high' })
    const usageEvent = { seq: 11, type: 'assistant/message', data: { turn: 1, message: { id: 'assistant-1' }, usage: { inputTokens: 10, outputTokens: 4, cacheReadTokens: 1 } } }
    harness.handlers.get('session/event')!({ id: 'session-1' }, usageEvent)
    harness.handlers.get('session/event')!({ id: 'session-1' }, usageEvent)
    await harness.setConfig({ ...initial, ledgerLimit: 1 })
    const status = await harness.tool.execute({})
    expect(status.ledger.entries).toHaveLength(1)
    expect(status.ledger.byTier.subscription).toEqual({ inputTokens: 10, outputTokens: 4, cacheReadTokens: 1, cacheWriteTokens: 0, reasoningTokens: 0 })
    expect(status.ledger.receipts.deduplicated).toBeGreaterThanOrEqual(0)
    dispose()
  })

  describe('prompt cache affinity & peak-hour schedule integration', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('reuses sticky route across turns on the same session and switches when sticky candidate enters cooldown', async () => {
      const harness = createHarness({
        ...sourceChain,
        sessionCacheAffinity: true,
        transientFailureThreshold: 1,
        cooldownMs: 60_000,
        stableCooldownMs: 0,
        profiles: [
          { id: 'coding', keywords: ['bug'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' } },
        ],
      })
      const dispose = apply(harness.ctx, {})
      await flushed()

      // Turn 1: starts on opencode-go, fails with stable QUOTA -> falls back to token-share
      await startTurn(harness, 1, 'fix this bug')
      expect(harness.requestConfig).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })
      expect(await harness.handlers.get('agent/request-error')!({
        agent: harness.agent, turn: 1, provider: 'opencode-go', failure: { code: 'QUOTA' },
      }, () => undefined)).toEqual({ kind: 'retry' })
      expect(harness.requestConfig).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-luna' })

      const statusMid = await harness.tool.execute({})
      expect(statusMid.stickyRoutes).toBe(1)

      // Turn 2 on same session: reuses sticky token-share directly
      await startTurn(harness, 2, 'fix another bug')
      expect(harness.requestConfig).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-luna' })

      // Turn 2: token-share hits transient 429 -> enters cooldown
      await harness.handlers.get('agent/request-error')!({
        agent: harness.agent, turn: 2, provider: 'token-share', failure: { status: 429 },
      }, () => ({ kind: 'pass' }))

      // Turn 3: sticky candidate token-share is cooling down -> switches back to opencode-go
      await startTurn(harness, 3, 'fix third bug')
      expect(harness.requestConfig).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })
      dispose()
    })

    it('deprioritizes peak sources, switches when sticky source enters peak-block, and reports activePeakSources', async () => {
      vi.useFakeTimers()
      // Start off-peak: Mon 20:00 CST
      vi.setSystemTime(Date.parse('2025-05-12T20:00:00+08:00'))

      const harness = createHarness({
        sources: [
          {
            id: 'opencode-go',
            provider: 'opencode-go',
            tier: 'subscription',
            priority: 1,
            schedule: { preset: 'cn-deepseek-peak', action: 'block' },
          },
          {
            id: 'token-share',
            provider: 'token-share',
            tier: 'unlimited',
            priority: 2,
          },
        ],
        profiles: [
          {
            id: 'coding',
            sticky: true,
            keywords: ['bug'],
            modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' },
          },
        ],
      })
      const dispose = apply(harness.ctx, {})
      await vi.advanceTimersByTimeAsync(20)

      // Turn 1 off-peak: opencode-go is selected and becomes sticky
      await startTurn(harness, 1, 'fix this bug')
      expect(harness.requestConfig).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })

      const offPeakStatus = await harness.tool.execute({})
      expect(offPeakStatus.stickyRoutes).toBe(1)
      expect(offPeakStatus.activePeakSources).toEqual([
        { sourceId: 'opencode-go', provider: 'opencode-go', action: 'block', inPeak: false },
      ])

      // Advance to Tue 10:00 CST (peak) -> sticky opencode-go is now peak-blocked -> switches to token-share
      vi.setSystemTime(Date.parse('2025-05-13T10:00:00+08:00'))
      await startTurn(harness, 2, 'fix another bug')
      expect(harness.requestConfig).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-luna' })

      const peakStatus = await harness.tool.execute({})
      expect(peakStatus.activePeakSources).toEqual([
        { sourceId: 'opencode-go', provider: 'opencode-go', action: 'block', inPeak: true },
      ])
      dispose()
    })
  })
})
