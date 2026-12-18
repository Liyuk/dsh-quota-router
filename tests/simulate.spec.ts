import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../src/config.ts'
import type { QuotaRouterConfig } from '../src/types.ts'
import { PRESETS, simulate, toYaml } from '../web/src/simulate.ts'

const PEAK_MON_10_CST = Date.parse('2026-06-15T10:00:00+08:00')
const OFFPEAK_MON_20_CST = Date.parse('2026-06-15T20:00:00+08:00')

describe('web/src/simulate', () => {
  it('reorders peak-deprioritized official source behind free pool during peak hours', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      allowPaidFallback: true,
      sources: [
        {
          id: 'deepseek-official',
          provider: 'deepseek',
          tier: 'paid',
          priority: 1,
          schedule: { preset: 'cn-deepseek-peak', action: 'deprioritize' },
        },
        {
          id: 'free-pool',
          provider: 'openrouter',
          tier: 'free',
          priority: 2,
        },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['code'],
          modelBySource: {
            'deepseek-official': 'deepseek-chat',
            'free-pool': 'deepseek/deepseek-chat-v3:free',
          },
        },
      ],
    }

    const res = simulate({
      config,
      message: 'help me code',
      now: PEAK_MON_10_CST,
      faults: {},
    })

    expect(res.errors).toEqual([])
    expect(res.profileId).toBe('coding')
    expect(res.finalRoute).toBe('openrouter/deepseek/deepseek-chat-v3:free')
    expect(res.chain.map((c) => c.sourceId)).toEqual(['free-pool', 'deepseek-official'])
    expect(res.chain[1]?.status).toBe('peak-deprioritized')
  })

  it('skips peak-blocked source during peak hours', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      allowPaidFallback: true,
      sources: [
        {
          id: 'deepseek-official',
          provider: 'deepseek',
          tier: 'paid',
          priority: 1,
          schedule: { preset: 'cn-deepseek-peak', action: 'block' },
        },
        {
          id: 'free-pool',
          provider: 'openrouter',
          tier: 'free',
          priority: 2,
        },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['code'],
          modelBySource: {
            'deepseek-official': 'deepseek-chat',
            'free-pool': 'deepseek/deepseek-chat-v3:free',
          },
        },
      ],
    }

    const res = simulate({
      config,
      message: 'help me code',
      now: PEAK_MON_10_CST,
      faults: {},
    })

    expect(res.errors).toEqual([])
    expect(res.finalRoute).toBe('openrouter/deepseek/deepseek-chat-v3:free')
    const official = res.chain.find((c) => c.sourceId === 'deepseek-official')
    expect(official?.status).toBe('peak-blocked')
  })

  it('restores original priority order during off-peak hours', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      allowPaidFallback: true,
      sources: [
        {
          id: 'deepseek-official',
          provider: 'deepseek',
          tier: 'paid',
          priority: 1,
          schedule: { preset: 'cn-deepseek-peak', action: 'deprioritize' },
        },
        {
          id: 'free-pool',
          provider: 'openrouter',
          tier: 'free',
          priority: 2,
        },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['code'],
          modelBySource: {
            'deepseek-official': 'deepseek-chat',
            'free-pool': 'deepseek/deepseek-chat-v3:free',
          },
        },
      ],
    }

    const res = simulate({
      config,
      message: 'help me code',
      now: OFFPEAK_MON_20_CST,
      faults: {},
    })

    expect(res.errors).toEqual([])
    expect(res.finalRoute).toBe('deepseek/deepseek-chat')
    expect(res.chain.map((c) => c.sourceId)).toEqual(['deepseek-official', 'free-pool'])
    expect(res.chain[0]?.status).toBe('auto')
  })

  it('respects holiday override during weekday peak hours', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      allowPaidFallback: true,
      sources: [
        {
          id: 'deepseek-official',
          provider: 'deepseek',
          tier: 'paid',
          priority: 1,
          schedule: {
            preset: 'cn-deepseek-peak',
            action: 'deprioritize',
            holidays: ['2026-06-15'],
          },
        },
        {
          id: 'free-pool',
          provider: 'openrouter',
          tier: 'free',
          priority: 2,
        },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['code'],
          modelBySource: {
            'deepseek-official': 'deepseek-chat',
            'free-pool': 'deepseek/deepseek-chat-v3:free',
          },
        },
      ],
    }

    const res = simulate({
      config,
      message: 'help me code',
      now: PEAK_MON_10_CST,
      faults: {},
    })

    expect(res.errors).toEqual([])
    expect(res.finalRoute).toBe('deepseek/deepseek-chat')
    expect(res.chain[0]?.status).toBe('auto')
  })

  it('retries 429 below threshold, then opens clamped cooldown (5s-10m) and falls back horizontally', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      transientFailureThreshold: 2,
      cooldownMs: 60_000,
      sources: [
        { id: 's1', provider: 'p1', tier: 'free', priority: 1 },
        { id: 's2', provider: 'p2', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['code'],
          modelBySource: { s1: 'm1', s2: 'm2' },
        },
      ],
    }

    // Retry-After 2s should clamp to 5s (5_000ms); 900s should clamp to 10m (600_000ms)
    const resClampedLow = simulate({
      config,
      message: 'code',
      now: OFFPEAK_MON_20_CST,
      faults: {
        s1: { kind: 'rate_limit', retryAfterSeconds: 2 },
        s2: 'ok',
      },
    })

    expect(resClampedLow.errors).toEqual([])
    expect(resClampedLow.finalRoute).toBe('p2/m2')
    expect(resClampedLow.trace.map((t) => t.state)).toEqual([
      'Healthy',
      'Retrying',
      'Cooldown',
      'HorizontalFallback',
      'Completed',
    ])
    const cooldownReceiptLow = resClampedLow.receipts.find((r) => r.eventType === 'cooldown')
    expect(cooldownReceiptLow?.cooldownMs).toBe(5_000)

    const resClampedHigh = simulate({
      config,
      message: 'code',
      now: OFFPEAK_MON_20_CST,
      faults: {
        s1: { kind: 'rate_limit', retryAfterSeconds: 900 },
        s2: 'ok',
      },
    })
    const cooldownReceiptHigh = resClampedHigh.receipts.find((r) => r.eventType === 'cooldown')
    expect(cooldownReceiptHigh?.cooldownMs).toBe(600_000)
  })

  it('falls back immediately on QUOTA without retrying', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      transientFailureThreshold: 3,
      sources: [
        { id: 's1', provider: 'p1', tier: 'free', priority: 1 },
        { id: 's2', provider: 'p2', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['code'],
          modelBySource: { s1: 'm1', s2: 'm2' },
        },
      ],
    }

    const res = simulate({
      config,
      message: 'code',
      now: OFFPEAK_MON_20_CST,
      faults: { s1: 'quota', s2: 'ok' },
    })

    expect(res.finalRoute).toBe('p2/m2')
    expect(res.trace.map((t) => t.state)).toEqual([
      'Healthy',
      'Cooldown',
      'HorizontalFallback',
      'Completed',
    ])
    expect(res.receipts.some((r) => r.eventType === 'retried')).toBe(false)
  })

  it('triggers VerticalEscalation when consecutive failures >= escalateAfterFailures', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      transientFailureThreshold: 2,
      sources: [
        { id: 's1', provider: 'p1', tier: 'subscription', priority: 1 },
        { id: 's2', provider: 'p2', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['code'],
          escalateTo: 'hard-coding',
          escalateAfterFailures: 2,
          modelBySource: { s1: 'm1', s2: 'm2' },
        },
        {
          id: 'hard-coding',
          keywords: ['hard'],
          modelBySource: { s1: 'm-strong-1', s2: 'm-strong-2' },
        },
      ],
    }

    const res = simulate({
      config: { ...config, stableCooldownMs: 0 },
      message: 'code this',
      now: OFFPEAK_MON_20_CST,
      faults: { s1: 'quota', s2: 'quota' },
    })

    // First failure on s1 (quota, turnFailures=1) -> fallback to s2; second failure on s2 (quota, turnFailures=2) -> escalate to hard-coding
    // Wait: s1 and s2 also fail in hard-coding if faults are set on s1 & s2; let's test s1=rate_limit (2 failures on s1) and s2=ok!
    expect(res.escalatedFrom).toBe('coding')
    expect(res.profileId).toBe('hard-coding')
    expect(res.trace.some((t) => t.state === 'VerticalEscalation')).toBe(true)

    const resSuccess = simulate({
      config,
      message: 'code this',
      now: OFFPEAK_MON_20_CST,
      faults: { s1: 'rate_limit', s2: 'ok' },
    })
    expect(resSuccess.escalatedFrom).toBe('coding')
    expect(resSuccess.profileId).toBe('hard-coding')
    expect(resSuccess.finalRoute).toBe('p2/m-strong-2')
  })

  it('escalates immediately before selection when escalateKeywords match', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      sources: [
        { id: 's1', provider: 'p1', tier: 'subscription', priority: 1 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['debug'],
          escalateTo: 'hard-coding',
          escalateKeywords: ['deep-debug'],
          modelBySource: { s1: 'm-fast' },
        },
        {
          id: 'hard-coding',
          keywords: ['hard'],
          modelBySource: { s1: 'm-deep' },
        },
      ],
    }

    const res = simulate({
      config,
      message: 'run deep-debug now',
      now: OFFPEAK_MON_20_CST,
      faults: {},
    })

    expect(res.escalatedFrom).toBe('coding')
    expect(res.profileId).toBe('hard-coding')
    expect(res.finalRoute).toBe('p1/m-deep')
    expect(res.trace[0]?.state).toBe('VerticalEscalation')
    expect(res.receipts[0]?.eventType).toBe('escalated')
  })

  it('skips paid source when allowPaidFallback is false', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      allowPaidFallback: false,
      sources: [
        { id: 'paid-src', provider: 'deepseek', tier: 'paid', priority: 1 },
        { id: 'free-src', provider: 'openrouter', tier: 'free', priority: 2 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['code'],
          modelBySource: { 'paid-src': 'deepseek-chat', 'free-src': 'free-model' },
        },
      ],
    }

    const res = simulate({
      config,
      message: 'code',
      now: OFFPEAK_MON_20_CST,
      faults: {},
    })

    expect(res.finalRoute).toBe('openrouter/free-model')
    expect(res.chain.find((c) => c.sourceId === 'paid-src')?.status).toBe('skipped-paid')
  })

  it('blocks source on budgetAction=block and allows on budgetAction=warn', () => {
    const baseConfig: QuotaRouterConfig = {
      enabled: true,
      dailyTokenBudget: { sub1: 100_000 },
      sources: [
        { id: 'sub1', provider: 'anthropic', tier: 'subscription', priority: 1 },
        { id: 'free1', provider: 'openrouter', tier: 'free', priority: 2 },
      ],
      profiles: [
        {
          id: 'general',
          keywords: ['doc'],
          modelBySource: { sub1: 'claude-sonnet', free1: 'free-chat' },
        },
      ],
    }

    const blocked = simulate({
      config: { ...baseConfig, budgetAction: 'block' },
      message: 'write doc',
      now: OFFPEAK_MON_20_CST,
      faults: {},
      budgetUsed: { sub1: 100_000 },
    })
    expect(blocked.finalRoute).toBe('openrouter/free-chat')
    expect(blocked.chain.find((c) => c.sourceId === 'sub1')?.status).toBe('budget-blocked')

    const warned = simulate({
      config: { ...baseConfig, budgetAction: 'warn' },
      message: 'write doc',
      now: OFFPEAK_MON_20_CST,
      faults: {},
      budgetUsed: { sub1: 100_000 },
    })
    expect(warned.finalRoute).toBe('anthropic/claude-sonnet')
    expect(warned.chain.find((c) => c.sourceId === 'sub1')?.status).toBe('auto')
  })

  it('reuses sticky source when healthy and sessionCacheAffinity is enabled', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      sessionCacheAffinity: true,
      sources: [
        { id: 's1', provider: 'p1', tier: 'free', priority: 1 },
        { id: 's2', provider: 'p2', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['code'],
          modelBySource: { s1: 'm1', s2: 'm2' },
        },
      ],
    }

    const res = simulate({
      config,
      message: 'code',
      now: OFFPEAK_MON_20_CST,
      faults: {},
      stickySourceId: 's2',
    })

    expect(res.finalRoute).toBe('p2/m2')
    expect(res.trace[0]?.detail).toContain('sticky')
  })

  it('simulates all 3 PRESETS without errors and serializes valid YAML', () => {
    expect(PRESETS).toHaveLength(3)
    for (const preset of PRESETS) {
      const now = preset.timeMode === 'offpeak' ? OFFPEAK_MON_20_CST : PEAK_MON_10_CST
      const res = simulate({
        config: preset.config,
        message: preset.message,
        now,
        faults: preset.faults,
        budgetUsed: preset.budgetUsed,
        ...(preset.stickySourceId ? { stickySourceId: preset.stickySourceId } : {}),
      })
      expect(res.errors).toEqual([])
      expect(res.profileId).toBeDefined()
      expect(res.finalRoute).toBeDefined()

      // Object form passes resolveConfig without throwing
      expect(() => resolveConfig(preset.config)).not.toThrow()

      // YAML output contains expected top-level & nested keys
      const yaml = toYaml(preset.config)
      expect(yaml).toContain('quota-router:')
      expect(yaml).toContain('sources:')
      expect(yaml).toContain('profiles:')
      expect(yaml).toContain('modelBySource:')
    }
  })

  it('opens stable cooldown on 402 fault and falls back to next candidate', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      stableCooldownMs: 900_000,
      sources: [
        { id: 's1', provider: 'p1', tier: 'free', priority: 1 },
        { id: 's2', provider: 'p2', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        { id: 'coding', keywords: ['code'], modelBySource: { s1: 'm1', s2: 'm2' } },
      ],
    }

    const res = simulate({
      config,
      message: 'code',
      now: OFFPEAK_MON_20_CST,
      faults: { s1: '402' },
    })

    expect(res.errors).toEqual([])
    expect(res.finalRoute).toBe('p2/m2')
    expect(res.receipts.some((r) => r.eventType === 'cooldown' && r.failureCode === 'ACCOUNT_QUOTA' && r.cooldownMs === 900_000)).toBe(true)
    expect(res.chain.find((c) => c.sourceId === 's1')?.status).toBe('cooling-down')
  })

  it('emits refused receipt on content_refused fault without fallback or escalation', () => {
    const config: QuotaRouterConfig = {
      enabled: true,
      sources: [
        { id: 's1', provider: 'p1', tier: 'free', priority: 1 },
        { id: 's2', provider: 'p2', tier: 'subscription', priority: 2 },
      ],
      profiles: [
        { id: 'coding', keywords: ['code'], escalateTo: 'hard', escalateAfterFailures: 1, modelBySource: { s1: 'm1', s2: 'm2' } },
        { id: 'hard', keywords: ['hard'], modelBySource: { s2: 'm3' } },
      ],
    }

    const res = simulate({
      config,
      message: 'code',
      now: OFFPEAK_MON_20_CST,
      faults: { s1: 'content_refused' },
    })

    expect(res.errors).toEqual([])
    expect(res.finalRoute).toBeUndefined()
    expect(res.escalatedFrom).toBeUndefined()
    expect(res.receipts.some((r) => r.eventType === 'refused' && r.failureCode === 'CONTENT_REFUSED')).toBe(true)
  })
})
