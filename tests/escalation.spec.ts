import { describe, expect, it, vi } from 'vitest'
import { resolveConfig } from '../src/config.ts'
import { apply } from '../src/index.ts'
import { projectSessionReceipt } from '../src/receipt-projection.ts'
import { installQuotaRouterWeb } from '../src/web.ts'
import { resolveCooldownMs } from '../src/router.ts'
import type { RouteReceipt } from '../src/types.ts'

type Handler = (...args: any[]) => any

function createHarness(config: any, opts: { emitError?: boolean } = {}) {
  const handlers = new Map<string, Handler>()
  const emitted: Array<{ event: string; payload: unknown }> = []
  const logs: Array<{ level: 'info' | 'warn'; args: unknown[] }> = []
  let tool: any
  let registeredNs: any
  const ctx: any = {
    settings: {
      register: (namespace: any) => {
        registeredNs = namespace
        return { get: () => config }
      },
      describe: () => [{ ns: registeredNs, value: config, user: config }],
    },
    llm: {
      listProviders: () => [
        { id: 'free-p' },
        { id: 'sub-p' },
        { id: 'unl-p' },
        { id: 'paid-p' },
      ],
      resolveModelInfo: async () => ({}),
      resolveCallConfig: async (value: any) => value,
    },
    logger: {
      info: (...args: unknown[]) => { logs.push({ level: 'info', args }) },
      warn: (...args: unknown[]) => { logs.push({ level: 'warn', args }) },
    },
    inject: () => {},
    on: (event: string, handler: Handler) => {
      handlers.set(event, handler)
      return () => handlers.delete(event)
    },
    emit: (event: string, payload: unknown) => {
      if (opts.emitError) throw new Error('listener boom')
      emitted.push({ event, payload })
    },
    tools: { register: (value: any) => { tool = value; return () => { tool = undefined } } },
  }
  let requestConfig: any
  const agent: any = {
    id: 'agent-1',
    ctx,
    session: {
      id: 'session-1',
      header: { origin: 'main' },
      requestHeader: () => (requestConfig === undefined ? undefined : { config: requestConfig }),
      append: (_type: string, payload: any) => { requestConfig = payload.header.config },
    },
  }
  return {
    ctx,
    handlers,
    agent,
    emitted,
    logs,
    get requestConfig() { return requestConfig },
    get tool() { return tool },
  }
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

describe('escalation config validation', () => {
  const sources = [
    { id: 'free', provider: 'free-p', tier: 'free' as const, priority: 1 },
    { id: 'sub', provider: 'sub-p', tier: 'subscription' as const, priority: 2 },
  ]

  it('resolves valid escalateTo, defaults escalateAfterFailures to 2, and defaults notifyOnSwitch to false', () => {
    const resolved = resolveConfig({
      sources,
      profiles: [
        {
          id: 'coding',
          keywords: ['bug'],
          modelBySource: { free: 'small-model' },
          escalateTo: 'hard-coding',
          escalateKeywords: ['deadlock', 'architecture'],
        },
        {
          id: 'hard-coding',
          keywords: ['deadlock'],
          modelBySource: { sub: 'big-model' },
        },
      ],
    })
    expect(resolved.notifyOnSwitch).toBe(false)
    expect(resolved.profiles[0]?.escalateTo).toBe('hard-coding')
    expect(resolved.profiles[0]?.escalateAfterFailures).toBe(2)
    expect(resolved.profiles[0]?.escalateKeywords).toEqual(['deadlock', 'architecture'])
  })

  it('rejects unknown escalateTo target', () => {
    expect(() => resolveConfig({
      sources,
      profiles: [
        { id: 'coding', keywords: ['bug'], modelBySource: { free: 'm1' }, escalateTo: 'nonexistent' },
      ],
    })).toThrow('references an unknown profile')
  })

  it('rejects self-referencing escalateTo', () => {
    expect(() => resolveConfig({
      sources,
      profiles: [
        { id: 'coding', keywords: ['bug'], modelBySource: { free: 'm1' }, escalateTo: 'coding' },
      ],
    })).toThrow('cannot reference itself')
  })

  it('rejects 2-node escalateTo cycles', () => {
    expect(() => resolveConfig({
      sources,
      profiles: [
        { id: 'a', keywords: ['a'], modelBySource: { free: 'm1' }, escalateTo: 'b' },
        { id: 'b', keywords: ['b'], modelBySource: { sub: 'm2' }, escalateTo: 'a' },
      ],
    })).toThrow('forms a cycle')
  })

  it('rejects invalid escalateAfterFailures', () => {
    for (const bad of [0, -1, 1.5]) {
      expect(() => resolveConfig({
        sources,
        profiles: [
          { id: 'a', keywords: ['a'], modelBySource: { free: 'm1' }, escalateTo: 'b', escalateAfterFailures: bad },
          { id: 'b', keywords: ['b'], modelBySource: { sub: 'm2' } },
        ],
      })).toThrow('escalateAfterFailures must be a positive integer')
    }
  })
})

describe('resolveCooldownMs', () => {
  const defaultMs = 60_000
  const now = Date.UTC(2026, 7, 21, 12, 0, 0)

  it('uses retryAfterMs and clamps to [5_000, 600_000]', () => {
    expect(resolveCooldownMs({ retryAfterMs: 30_000 }, defaultMs, now)).toBe(30_000)
    expect(resolveCooldownMs({ retryAfterMs: 1_000 }, defaultMs, now)).toBe(5_000)
    expect(resolveCooldownMs({ retryAfterMs: 900_000 }, defaultMs, now)).toBe(600_000)
  })

  it('parses numeric Retry-After headers case-insensitively and clamps', () => {
    expect(resolveCooldownMs({ headers: { 'Retry-After': '45' } }, defaultMs, now)).toBe(45_000)
    expect(resolveCooldownMs({ headers: { 'RETRY-AFTER': '2' } }, defaultMs, now)).toBe(5_000)
    expect(resolveCooldownMs({ headers: { 'retry-after': '1200' } }, defaultMs, now)).toBe(600_000)
    expect(resolveCooldownMs({ headers: { 'retry-after': '0' } }, defaultMs, now)).toBe(defaultMs)
  })

  it('parses HTTP-date Retry-After headers and clamps', () => {
    const future = new Date(now + 120_000).toUTCString()
    expect(resolveCooldownMs({ headers: { 'Retry-After': future } }, defaultMs, now)).toBe(120_000)
    const tooSoon = new Date(now + 1_000).toUTCString()
    expect(resolveCooldownMs({ headers: { 'Retry-After': tooSoon } }, defaultMs, now)).toBe(5_000)
    const past = new Date(now - 10_000).toUTCString()
    expect(resolveCooldownMs({ headers: { 'Retry-After': past } }, defaultMs, now)).toBe(defaultMs)
  })

  it('falls back to defaultCooldownMs when no valid override is present', () => {
    expect(resolveCooldownMs({}, defaultMs, now)).toBe(defaultMs)
    expect(resolveCooldownMs({ retryAfterMs: -5, headers: { 'Retry-After': 'not-a-date' } }, defaultMs, now)).toBe(defaultMs)
  })
})

describe('runtime vertical escalation and switch notice', () => {
  it('immediately escalates on escalateKeywords during pre-step', async () => {
    const harness = createHarness({
      notifyOnSwitch: true,
      sources: [
        { id: 'free', provider: 'free-p', tier: 'free', priority: 1 },
        { id: 'sub', provider: 'sub-p', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['fix'],
          escalateTo: 'hard-coding',
          escalateKeywords: ['race condition'],
          modelBySource: { free: 'fast-model' },
        },
        {
          id: 'hard-coding',
          keywords: ['deadlock'],
          modelBySource: { sub: 'strong-model' },
        },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'Please fix this race condition')
    expect(harness.requestConfig).toMatchObject({ provider: 'sub-p', model: 'strong-model' })
    expect(harness.emitted).toHaveLength(1)
    expect(harness.emitted[0]).toEqual({
      event: 'quota-router/switch',
      payload: {
        reason: 'escalated',
        profileId: 'hard-coding',
        provider: 'sub-p',
        model: 'strong-model',
        sourceTier: 'subscription',
      },
    })

    const status = await harness.tool.execute({})
    expect(status.ledger.receipts.receipts[0]?.eventType).toBe('escalated')
    dispose()
  })

  it('escalates when horizontal candidates are exhausted', async () => {
    const harness = createHarness({
      notifyOnSwitch: true,
      sources: [
        { id: 'free', provider: 'free-p', tier: 'free', priority: 1 },
        { id: 'sub', provider: 'sub-p', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        {
          id: 'simple',
          keywords: ['summarize'],
          escalateTo: 'coding',
          escalateAfterFailures: 3,
          modelBySource: { free: 'mini-model' },
        },
        {
          id: 'coding',
          keywords: ['bug'],
          modelBySource: { sub: 'coder-model' },
        },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'summarize this')
    expect(harness.requestConfig).toMatchObject({ provider: 'free-p', model: 'mini-model' })

    const retry = await harness.handlers.get('agent/request-error')!(
      { agent: harness.agent, turn: 1, provider: 'free-p', failure: { code: 'QUOTA' } },
      () => ({ kind: 'pass' }),
    )
    expect(retry).toEqual({ kind: 'retry' })
    expect(harness.requestConfig).toMatchObject({ provider: 'sub-p', model: 'coder-model' })
    expect(harness.emitted.at(-1)).toEqual({
      event: 'quota-router/switch',
      payload: {
        reason: 'escalated',
        profileId: 'coding',
        provider: 'sub-p',
        model: 'coder-model',
        sourceTier: 'subscription',
        failureCode: 'QUOTA',
      },
    })
    dispose()
  })

  it('falls back horizontally first and then escalates after escalateAfterFailures', async () => {
    const harness = createHarness({
      notifyOnSwitch: true,
      sources: [
        { id: 'free', provider: 'free-p', tier: 'free', priority: 1 },
        { id: 'sub', provider: 'sub-p', tier: 'subscription', priority: 2 },
        { id: 'unl', provider: 'unl-p', tier: 'unlimited', priority: 3 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['bug'],
          escalateTo: 'hard-coding',
          escalateAfterFailures: 2,
          modelBySource: { free: 'm1', sub: 'm2', unl: 'm3' },
        },
        {
          id: 'hard-coding',
          keywords: ['deadlock'],
          modelBySource: { unl: 'terra-model' },
        },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'fix this bug')
    expect(harness.requestConfig).toMatchObject({ provider: 'free-p', model: 'm1' })

    // Failure 1 (< 2): horizontal fallback to sub-p/m2
    expect(await harness.handlers.get('agent/request-error')!(
      { agent: harness.agent, turn: 1, provider: 'free-p', failure: { code: 'QUOTA' } },
      () => ({ kind: 'pass' }),
    )).toEqual({ kind: 'retry' })
    expect(harness.requestConfig).toMatchObject({ provider: 'sub-p', model: 'm2' })

    // Failure 2 (>= 2): vertical escalation to hard-coding (unl-p/terra-model)
    expect(await harness.handlers.get('agent/request-error')!(
      { agent: harness.agent, turn: 1, provider: 'sub-p', failure: { code: 'QUOTA' } },
      () => ({ kind: 'pass' }),
    )).toEqual({ kind: 'retry' })
    expect(harness.requestConfig).toMatchObject({ provider: 'unl-p', model: 'terra-model' })

    expect(harness.emitted.map((e) => (e.payload as any).reason)).toEqual(['fallback', 'escalated'])
    dispose()
  })

  it('respects allowPaidFallback: false and dailyTokenBudget on escalated target profile', async () => {
    const harness = createHarness({
      allowPaidFallback: false,
      stableCooldownMs: 0,
      dailyTokenBudget: { sub: 100 },
      sources: [
        { id: 'free', provider: 'free-p', tier: 'free', priority: 1 },
        { id: 'sub', provider: 'sub-p', tier: 'subscription', priority: 2 },
        { id: 'paid', provider: 'paid-p', tier: 'paid', priority: 3, autoEligible: true },
        { id: 'unl', provider: 'unl-p', tier: 'unlimited', priority: 4 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['bug'],
          escalateTo: 'hard-coding',
          escalateAfterFailures: 1,
          modelBySource: { free: 'm1', sub: 'm2' },
        },
        {
          id: 'hard-coding',
          keywords: ['deadlock'],
          modelBySource: { paid: 'paid-model', sub: 'sub-model', unl: 'unl-model' },
        },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()

    // Turn 1 uses sub-p via a coding fallback or direct usage to exhaust sub budget
    await startTurn(harness, 1, 'fix bug')
    expect(await harness.handlers.get('agent/request-error')!(
      { agent: harness.agent, turn: 1, provider: 'free-p', failure: { code: 'QUOTA' } },
      () => ({ kind: 'pass' }),
    )).toEqual({ kind: 'retry' })
    // Escalated to hard-coding, paid is blocked by allowPaidFallback=false, so sub is picked first
    expect(harness.requestConfig).toMatchObject({ provider: 'sub-p', model: 'sub-model' })

    // Record 150 tokens on turn 1 (sub) to exceed dailyTokenBudget.sub (100)
    harness.handlers.get('session/event')!(
      harness.agent.session,
      { seq: 1, type: 'assistant/message', data: { turn: 1, step: 1, usage: { inputTokens: 100, outputTokens: 50 } } },
    )

    // Turn 2 escalates to hard-coding; paid is blocked and sub is budget-blocked, so unl is chosen
    await startTurn(harness, 2, 'fix another bug')
    expect(await harness.handlers.get('agent/request-error')!(
      { agent: harness.agent, turn: 2, provider: 'free-p', failure: { code: 'QUOTA' } },
      () => ({ kind: 'pass' }),
    )).toEqual({ kind: 'retry' })
    expect(harness.requestConfig).toMatchObject({ provider: 'unl-p', model: 'unl-model' })
    dispose()
  })

  it('never breaks routing if quota-router/switch listener throws', async () => {
    const harness = createHarness({
      notifyOnSwitch: true,
      sources: [
        { id: 'free', provider: 'free-p', tier: 'free', priority: 1 },
        { id: 'sub', provider: 'sub-p', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        { id: 'coding', keywords: ['bug'], escalateTo: 'hard-coding', modelBySource: { free: 'm1' } },
        { id: 'hard-coding', keywords: ['deadlock'], modelBySource: { sub: 'm2' } },
      ],
    }, { emitError: true })
    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'fix bug')
    const retry = await harness.handlers.get('agent/request-error')!(
      { agent: harness.agent, turn: 1, provider: 'free-p', failure: { code: 'QUOTA' } },
      () => ({ kind: 'pass' }),
    )
    expect(retry).toEqual({ kind: 'retry' })
    expect(harness.requestConfig).toMatchObject({ provider: 'sub-p', model: 'm2' })
    dispose()
  })
})

describe('projectSessionReceipt escalations summary', () => {
  it('counts escalated receipts and maps escalated turn status to fallback', () => {
    const receipts: RouteReceipt[] = [
      {
        eventId: 'e1',
        eventType: 'selected',
        policyVersion: 'v1',
        occurredAt: '2026-08-21T08:00:00.000Z',
        sessionId: 's1',
        turnId: 1,
        profileId: 'coding',
        route: { provider: 'free-p', model: 'm1' },
      },
      {
        eventId: 'e2',
        eventType: 'escalated',
        policyVersion: 'v1',
        occurredAt: '2026-08-21T08:00:01.000Z',
        sessionId: 's1',
        turnId: 1,
        profileId: 'hard-coding',
        route: { provider: 'sub-p', model: 'm2' },
      },
    ]
    const projected = projectSessionReceipt({
      sessionId: 's1',
      receipts,
      usageByTier: {},
      droppedReceipts: 0,
      deduplicated: 0,
      conflicts: 0,
    })
    expect(projected.summary.escalations).toBe(1)
    expect(projected.turns[0]?.status).toBe('fallback')
  })
})

describe('stableCooldownMs and refusal receipt / escalation bugfix', () => {
  it('opens cross-turn cooldown on 402 / ACCOUNT_QUOTA when stableCooldownMs > 0', async () => {
    const harness = createHarness({
      stableCooldownMs: 900_000,
      sources: [
        { id: 'free', provider: 'free-p', tier: 'free', priority: 1 },
        { id: 'sub', provider: 'sub-p', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        { id: 'coding', keywords: ['bug'], modelBySource: { free: 'm1', sub: 'm2' } },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'fix bug')
    expect(harness.requestConfig).toMatchObject({ provider: 'free-p', model: 'm1' })

    const retry = await harness.handlers.get('agent/request-error')!(
      { agent: harness.agent, turn: 1, provider: 'free-p', failure: { code: 'ACCOUNT_QUOTA', status: 402 } },
      () => ({ kind: 'pass' }),
    )
    expect(retry).toEqual({ kind: 'retry' })
    expect(harness.requestConfig).toMatchObject({ provider: 'sub-p', model: 'm2' })

    const status1 = await harness.tool.execute({})
    expect(status1.cooldowns).toHaveLength(1)

    // Turn 2 should skip free-p because it is in stable cooldown
    await startTurn(harness, 2, 'fix another bug')
    expect(harness.requestConfig).toMatchObject({ provider: 'sub-p', model: 'm2' })

    dispose()
  })

  it('disables cross-turn cooldown for stable failures when stableCooldownMs is 0', async () => {
    const harness = createHarness({
      stableCooldownMs: 0,
      sources: [
        { id: 'free', provider: 'free-p', tier: 'free', priority: 1 },
        { id: 'sub', provider: 'sub-p', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        { id: 'coding', keywords: ['bug'], modelBySource: { free: 'm1', sub: 'm2' } },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'fix bug')
    await harness.handlers.get('agent/request-error')!(
      { agent: harness.agent, turn: 1, provider: 'free-p', failure: { status: 402, message: 'credit balance is too low' } },
      () => ({ kind: 'pass' }),
    )
    expect(harness.requestConfig).toMatchObject({ provider: 'sub-p', model: 'm2' })

    const status1 = await harness.tool.execute({})
    expect(status1.cooldowns).toHaveLength(0)

    // Turn 2 still tries free-p first when stableCooldownMs is 0
    await startTurn(harness, 2, 'fix another bug')
    expect(harness.requestConfig).toMatchObject({ provider: 'free-p', model: 'm1' })

    dispose()
  })

  it('emits refused receipt and does not increment state.failures on 400 content refusal', async () => {
    const harness = createHarness({
      transientFailureThreshold: 3,
      sources: [
        { id: 'free', provider: 'free-p', tier: 'free', priority: 1 },
        { id: 'sub', provider: 'sub-p', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['bug'],
          escalateTo: 'hard-coding',
          escalateAfterFailures: 2,
          modelBySource: { free: 'm1', sub: 'm2' },
        },
        {
          id: 'hard-coding',
          keywords: ['deadlock'],
          modelBySource: { sub: 'm3' },
        },
      ],
    })

    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'fix bug')
    expect(harness.requestConfig).toMatchObject({ provider: 'free-p', model: 'm1' })

    // 1. 400 content refusal -> other, should NOT increment state.failures, emits refused receipt
    const res1 = await harness.handlers.get('agent/request-error')!(
      { agent: harness.agent, turn: 1, provider: 'free-p', failure: { code: 'CONTENT_REFUSED', status: 400 } },
      () => ({ kind: 'pass' }),
    )
    expect(res1).toEqual({ kind: 'pass' })
    expect(harness.requestConfig).toMatchObject({ provider: 'free-p', model: 'm1' })

    // 2. Single 429 -> state.failures becomes 1 (< escalateAfterFailures: 2), should NOT escalate
    const res2 = await harness.handlers.get('agent/request-error')!(
      { agent: harness.agent, turn: 1, provider: 'free-p', failure: { code: 'RATE_LIMIT', status: 429 } },
      () => ({ kind: 'pass' }),
    )
    expect(res2).toEqual({ kind: 'pass' })
    expect(harness.requestConfig).toMatchObject({ provider: 'free-p', model: 'm1' })

    const status = await harness.tool.execute({})
    const receipts: RouteReceipt[] = status.ledger.receipts.receipts
    expect(receipts.some((r) => r.eventType === 'refused')).toBe(true)

    const projected = projectSessionReceipt({
      sessionId: 'session-1',
      receipts,
      usageByTier: {},
      droppedReceipts: 0,
      deduplicated: 0,
      conflicts: 0,
    })
    expect(projected.summary.refusals).toBe(1)

    dispose()
  })
})
