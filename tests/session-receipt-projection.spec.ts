import { describe, expect, it } from 'vitest'
import { projectSessionReceipt } from '../src/receipt-projection.ts'
import type { RouteReceipt, UsageTotals } from '../src/types.ts'

const zero: UsageTotals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 }

function receipt(overrides: Partial<RouteReceipt> & Pick<RouteReceipt, 'eventId' | 'eventType' | 'occurredAt'>): RouteReceipt {
  return {
    policyVersion: 'policy-v1', policyFingerprint: 'policy-fingerprint', sessionId: 'session-a', agentId: 'agent-a', turnId: 1,
    profileId: 'coding', candidateIdentity: '["coding","primary"]', route: { provider: 'primary', model: 'mimo' }, sourceTier: 'subscription', ...overrides,
  }
}

describe('session receipt projection', () => {
  it('isolates one session and folds its route lifecycle into turn rows', () => {
    const receipts = [
      receipt({ eventId: 'a-selected', eventType: 'selected', occurredAt: '2026-08-21T08:00:00.000Z' }),
      receipt({ eventId: 'b-selected', eventType: 'selected', occurredAt: '2026-08-21T08:00:00.500Z', sessionId: 'session-b' }),
      receipt({ eventId: 'a-fallback', eventType: 'fallback', occurredAt: '2026-08-21T08:00:01.000Z', candidateIdentity: '["coding","backup"]', route: { provider: 'backup', model: 'luna' }, sourceTier: 'unlimited', failureCode: 'QUOTA' }),
      receipt({ eventId: 'a-completed', eventType: 'completed', occurredAt: '2026-08-21T08:00:02.000Z', candidateIdentity: '["coding","backup"]', route: { provider: 'backup', model: 'luna' }, sourceTier: 'unlimited' }),
    ]
    const result = projectSessionReceipt({ sessionId: 'session-a', receipts, usageByTier: { subscription: { ...zero, inputTokens: 10 }, unlimited: { ...zero, outputTokens: 4 } }, droppedReceipts: 0, deduplicated: 1, conflicts: 0 })
    expect(result.receipts.map((value) => value.eventId)).toEqual(['a-selected', 'a-fallback', 'a-completed'])
    expect(result.turns[0]).toMatchObject({ turnId: '1', status: 'completed', firstRoute: 'primary/mimo', finalRoute: 'backup/luna' })
    expect(result.summary).toMatchObject({ turns: 1, selected: 1, fallbacks: 1, completed: 1 })
    expect(result.usageByTier.unlimited?.outputTokens).toBe(4)
    expect(result.completeness).toBe('complete-in-process')
  })

  it('reports truncated and unavailable snapshots explicitly', () => {
    expect(projectSessionReceipt({ sessionId: 'session-a', receipts: [], usageByTier: {}, droppedReceipts: 3, deduplicated: 0, conflicts: 0 })).toMatchObject({ completeness: 'truncated', droppedReceipts: 3 })
    expect(projectSessionReceipt({ sessionId: 'session-z', receipts: [], usageByTier: {}, droppedReceipts: 0, deduplicated: 0, conflicts: 0, observed: false }).completeness).toBe('not-available')
  })

  it('uses append sequence to preserve lifecycle order within one millisecond', () => {
    const at = '2026-08-21T08:00:00.000Z'
    const result = projectSessionReceipt({ sessionId: 'session-a', receipts: [
      receipt({ eventId: 'completed-hash', eventType: 'completed', occurredAt: at, sequence: 3 }),
      receipt({ eventId: 'selected-hash', eventType: 'selected', occurredAt: at, sequence: 1 }),
      receipt({ eventId: 'fallback-hash', eventType: 'fallback', occurredAt: at, sequence: 2, route: { provider: 'backup', model: 'luna' } }),
    ], usageByTier: {}, droppedReceipts: 0, deduplicated: 0, conflicts: 0 })
    expect(result.receipts.map((event) => event.eventType)).toEqual(['selected', 'fallback', 'completed'])
    expect(result.turns[0]?.status).toBe('completed')
  })

  it('returns detached receipts and usage totals', () => {
    const source = receipt({ eventId: 'one', eventType: 'selected', occurredAt: '2026-08-21T08:00:00.000Z', usage: { inputTokens: 2 } })
    const result = projectSessionReceipt({ sessionId: 'session-a', receipts: [source], usageByTier: { subscription: { ...zero, inputTokens: 2 } }, droppedReceipts: 0, deduplicated: 0, conflicts: 0 })
    result.receipts[0]!.route!.provider = 'mutated'
    result.usageByTier.subscription!.inputTokens = 99
    expect(source.route?.provider).toBe('primary')
  })
})
