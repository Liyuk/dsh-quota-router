import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BudgetTracker } from '../src/budget.ts'
import { resolveConfig } from '../src/config.ts'
import { QuotaRouterError } from '../src/errors.ts'
import { apply } from '../src/index.ts'

type Handler = (...args: any[]) => any

function createHarness(config: any) {
  const handlers = new Map<string, Handler>()
  const watchers = new Set<(next: any, previous: any) => void | Promise<void>>()
  const warnings: string[] = []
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
      listProviders: () => [{ id: 'opencode-go' }, { id: 'token-share' }],
      resolveModelInfo: async () => ({}),
      resolveCallConfig: async (value: any) => value,
    },
    logger: {
      info: () => {},
      warn: (...args: unknown[]) => {
        warnings.push(args.map((arg) => String(arg)).join(' '))
      },
    },
    inject: () => {},
    on: (event: string, handler: Handler) => {
      handlers.set(event, handler)
      return () => handlers.delete(event)
    },
    tools: {
      register: (value: any) => {
        tool = value
        return () => {
          tool = undefined
        }
      },
    },
  }
  let requestConfig: any
  const agent: any = {
    id: 'agent-1',
    ctx,
    session: {
      id: 'session-1',
      header: { origin: 'main' },
      requestHeader: () => (requestConfig === undefined ? undefined : { config: requestConfig }),
      append: (_type: string, payload: any) => {
        requestConfig = payload.header.config
      },
    },
  }
  return {
    ctx,
    handlers,
    agent,
    warnings,
    get requestConfig() {
      return requestConfig
    },
    get tool() {
      return tool
    },
  }
}

async function flushed(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 20))
}

async function startTurn(harness: ReturnType<typeof createHarness>, turn: number, text: string): Promise<void> {
  const messages = [{ source: { kind: 'user' }, content: [{ type: 'text', text }] }]
  await harness.handlers.get('agent/pre-step')!(
    {
      agent: harness.agent,
      turn,
      messages,
    },
    async () => ({ kind: 'enter', messages }),
  )
}

describe('budget config validation', () => {
  it('resolves defaults and validates budget fields', () => {
    const defaults = resolveConfig({})
    expect(defaults.dailyTokenBudget).toEqual({})
    expect(defaults.budgetAction).toBe('block')
    expect(defaults.budgetTimezone).toBe('UTC')
    expect(defaults.persistence).toBeUndefined()

    const custom = resolveConfig({
      dailyTokenBudget: { 'opencode-go': 10_000, subscription: 50_000 },
      budgetAction: 'warn',
      budgetTimezone: 'Asia/Shanghai',
      persistence: { path: '/tmp/budget.jsonl' },
    })
    expect(custom.dailyTokenBudget).toEqual({ 'opencode-go': 10_000, subscription: 50_000 })
    expect(custom.budgetAction).toBe('warn')
    expect(custom.budgetTimezone).toBe('Asia/Shanghai')
    expect(custom.persistence).toEqual({ path: '/tmp/budget.jsonl' })

    expect(() => resolveConfig({ dailyTokenBudget: { a: -1 } })).toThrow(QuotaRouterError)
    expect(() => resolveConfig({ dailyTokenBudget: { a: Number.NaN } })).toThrow(QuotaRouterError)
    expect(() => resolveConfig({ dailyTokenBudget: { a: 1.5 } })).toThrow(QuotaRouterError)
    expect(() => resolveConfig({ budgetAction: 'invalid' as any })).toThrow(QuotaRouterError)
    expect(() => resolveConfig({ budgetTimezone: 'Not/A_Timezone' })).toThrow(QuotaRouterError)
  })
})

describe('BudgetTracker', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('enforces per-source and per-tier daily token caps', () => {
    const tracker = new BudgetTracker({
      limits: {
        'opencode-go': 1000,
        subscription: 1500,
      },
      timezone: 'UTC',
    })
    const now = Date.UTC(2026, 0, 15, 12, 0, 0)

    expect(tracker.check({ sourceId: 'opencode-go', sourceTier: 'subscription' }, now)).toEqual({ exceeded: false })

    tracker.record('opencode-go', 'subscription', 1000, now)
    expect(tracker.check({ sourceId: 'opencode-go', sourceTier: 'subscription' }, now)).toEqual({
      exceeded: true,
      key: 'opencode-go',
      used: 1000,
      limit: 1000,
    })

    // Another source sharing the same tier is still under the tier cap (1000 < 1500)
    expect(tracker.check({ sourceId: 'other-sub', sourceTier: 'subscription' }, now)).toEqual({ exceeded: false })

    // Exceeding the tier cap blocks other sources in that tier
    tracker.record('other-sub', 'subscription', 500, now)
    expect(tracker.check({ sourceId: 'other-sub', sourceTier: 'subscription' }, now)).toEqual({
      exceeded: true,
      key: 'subscription',
      used: 1500,
      limit: 1500,
    })

    expect(tracker.snapshot(now)).toEqual({
      day: '2026-01-15',
      timezone: 'UTC',
      action: 'block',
      bySource: { 'opencode-go': 1000, 'other-sub': 500 },
      byTier: { subscription: 1500 },
      limits: { 'opencode-go': 1000, subscription: 1500 },
    })
  })

  it('rolls over at the day boundary in the configured timezone', () => {
    const tracker = new BudgetTracker({
      limits: { 'opencode-go': 500 },
      timezone: 'Asia/Shanghai',
    })
    // 2026-01-15 15:50 UTC = 2026-01-15 23:50 Asia/Shanghai
    const day1 = Date.UTC(2026, 0, 15, 15, 50, 0)
    // 2026-01-15 16:05 UTC = 2026-01-16 00:05 Asia/Shanghai
    const day2 = Date.UTC(2026, 0, 15, 16, 5, 0)

    tracker.record('opencode-go', 'subscription', 600, day1)
    expect(tracker.check({ sourceId: 'opencode-go', sourceTier: 'subscription' }, day1).exceeded).toBe(true)
    expect(tracker.check({ sourceId: 'opencode-go', sourceTier: 'subscription' }, day2)).toEqual({ exceeded: false })
    expect(tracker.snapshot(day2)).toMatchObject({
      day: '2026-01-16',
      timezone: 'Asia/Shanghai',
      bySource: {},
      byTier: {},
    })
  })

  it('persists records to JSONL and hydrates only today’s valid lines', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'quota-router-budget-'))
    tempDirs.push(dir)
    const filePath = join(dir, 'nested', 'budget.jsonl')

    const day1 = Date.UTC(2026, 0, 14, 10, 0, 0)
    const day2 = Date.UTC(2026, 0, 15, 10, 0, 0)

    // Hydrate on missing file should not throw
    const emptyTracker = new BudgetTracker({
      limits: { 'opencode-go': 1000 },
      persistencePath: filePath,
    })
    await expect(emptyTracker.hydrate(day2)).resolves.toBeUndefined()

    const writer = new BudgetTracker({
      limits: { 'opencode-go': 1000 },
      persistencePath: filePath,
    })
    writer.record('opencode-go', 'subscription', 300, day1)
    writer.record('opencode-go', 'subscription', 700, day2)
    writer.record('token-share', 'unlimited', 250, day2)
    await writer.flush()

    // Append a malformed line to verify graceful handling
    const existing = await readFile(filePath, 'utf8')
    await writeFile(filePath, `${existing}{not-valid-json\n`, 'utf8')

    const reader = new BudgetTracker({
      limits: { 'opencode-go': 1000 },
      persistencePath: filePath,
    })
    await reader.hydrate(day2)

    expect(reader.snapshot(day2)).toEqual({
      day: '2026-01-15',
      timezone: 'UTC',
      action: 'block',
      bySource: { 'opencode-go': 700, 'token-share': 250 },
      byTier: { subscription: 700, unlimited: 250 },
      limits: { 'opencode-go': 1000 },
    })
    expect(reader.check({ sourceId: 'opencode-go', sourceTier: 'subscription' }, day2)).toEqual({ exceeded: false })

    // Adding 300 more hits the 1000 cap
    reader.record('opencode-go', 'subscription', 300, day2)
    await reader.flush()
    expect(reader.check({ sourceId: 'opencode-go', sourceTier: 'subscription' }, day2)).toEqual({
      exceeded: true,
      key: 'opencode-go',
      used: 1000,
      limit: 1000,
    })
  })
})

describe('budget integration in apply()', () => {
  it('blocks exceeded primary source on next turn and reports budget in quota_router_status', async () => {
    const harness = createHarness({
      sessionCacheAffinity: true,
      dailyTokenBudget: { 'opencode-go': 1000 },
      budgetAction: 'block',
      sources: [
        { id: 'opencode-go', provider: 'opencode-go', tier: 'subscription', priority: 1 },
        { id: 'token-share', provider: 'token-share', tier: 'unlimited', priority: 2 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['bug'],
          modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' },
        },
      ],
    })

    const dispose = apply(harness.ctx, {})
    await flushed()

    // Turn 1 routes to primary source and establishes sticky route
    await startTurn(harness, 1, 'Fix this bug')
    expect(harness.requestConfig).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })

    // Report 1200 tokens (800 input + 400 output) for turn 1
    harness.handlers.get('session/event')!(harness.agent.session, {
      seq: 1,
      type: 'assistant/message',
      data: {
        turn: 1,
        usage: { inputTokens: 800, outputTokens: 400 },
      },
    })

    // Turn 2 should clear sticky route and fall back to token-share
    await startTurn(harness, 2, 'Fix another bug')
    expect(harness.requestConfig).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-luna' })

    const status = await harness.tool.execute({})
    expect(status.budget).toMatchObject({
      action: 'block',
      timezone: 'UTC',
      bySource: { 'opencode-go': 1200 },
      byTier: { subscription: 1200 },
      limits: { 'opencode-go': 1000 },
    })

    dispose()
  })

  it('logs a warning and allows routing when budgetAction is warn', async () => {
    const harness = createHarness({
      dailyTokenBudget: { 'opencode-go': 1000 },
      budgetAction: 'warn',
      sources: [
        { id: 'opencode-go', provider: 'opencode-go', tier: 'subscription', priority: 1 },
        { id: 'token-share', provider: 'token-share', tier: 'unlimited', priority: 2 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['bug'],
          modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna' },
        },
      ],
    })

    const dispose = apply(harness.ctx, {})
    await flushed()

    await startTurn(harness, 1, 'Fix this bug')
    expect(harness.requestConfig).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })

    harness.handlers.get('session/event')!(harness.agent.session, {
      seq: 1,
      type: 'assistant/message',
      data: {
        turn: 1,
        usage: { inputTokens: 700, outputTokens: 500 },
      },
    })

    await startTurn(harness, 2, 'Fix another bug')
    expect(harness.requestConfig).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })
    expect(harness.warnings.some((line) => line.includes('daily token budget exceeded'))).toBe(true)

    dispose()
  })
})
