import { describe, expect, it } from 'vitest'
import { Ledger } from '../src/ledger.ts'

const decision = {
  profileId: 'coding', candidateIndex: 0,
  selection: { provider: 'opencode-go', model: 'mimo-v2.5' }, sourceTier: 'subscription' as const,
}

describe('ledger', () => {
  it('keeps a bounded decision audit trail and aggregates usage by source tier', () => {
    const ledger = new Ledger(2)
    ledger.append('a', decision, 2, 'initial')
    ledger.append('a', { ...decision, candidateIndex: 1, selection: { provider: 'token-share', model: 'gpt-5.6-luna' }, sourceTier: 'unlimited' }, 2, 'fallback', 'QUOTA')
    ledger.append('b', decision, 2, 'initial')
    ledger.recordUsage('subscription', { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2 })
    ledger.recordCooldown({ route: JSON.stringify(['opencode-go', 'mimo-v2.5', '']), until: 123, state: 'opened' })
    ledger.recordCooldown({ route: JSON.stringify(['opencode-go', 'mimo-v2.5', '']), until: 123, state: 'ended' })
    ledger.resize(1)
    const snapshot = ledger.snapshot()
    expect(snapshot.entries).toHaveLength(1)
    expect(snapshot.cooldowns).toHaveLength(1)
    expect(snapshot.entries[0]?.reason).toBe('initial')
    expect(snapshot.byTier.subscription).toEqual({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 0, reasoningTokens: 0 })
  })

  it('deduplicates retained receipts and keyed usage without changing the legacy snapshot', () => {
    const ledger = new Ledger(2)
    const receipt = { eventId: 'session-1:1', eventType: 'selected' as const, policyVersion: 'p1', occurredAt: '1970-01-01T00:00:00.000Z', candidateIdentity: 'coding/free' }
    expect(ledger.appendReceipt(receipt)).toBe('appended')
    expect(ledger.appendReceipt({ ...receipt, occurredAt: '1970-01-01T00:00:01.000Z' })).toBe('duplicate')
    expect(ledger.appendReceipt({ ...receipt, candidateIdentity: 'hard-coding/free' })).toBe('conflict')
    expect(ledger.appendReceipt({ ...receipt, eventId: 'session-1:2' })).toBe('appended')

    expect(ledger.recordUsage('subscription', { inputTokens: 10 }, 'session-1:3')).toBe(true)
    expect(ledger.recordUsage('subscription', { inputTokens: 10 }, 'session-1:3')).toBe(false)
    expect(ledger.recordUsage('subscription', { outputTokens: 4 }, 'session-1:4')).toBe(true)

    const snapshot = ledger.snapshot()
    expect(snapshot.receipts.receipts.map((value) => value.eventId)).toEqual(['session-1:1', 'session-1:2'])
    expect(snapshot.receipts).toMatchObject({ deduplicated: 2, conflicts: 1 })
    expect(snapshot.byTier.subscription).toEqual({ inputTokens: 10, outputTokens: 4, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 })
    snapshot.receipts.receipts[0]!.candidateIdentity = 'mutated'
    expect(ledger.snapshot().receipts.receipts[0]?.candidateIdentity).toBe('coding/free')
  })

  it('trims usage idempotency keys when the ledger limit shrinks', () => {
    const ledger = new Ledger(2)
    expect(ledger.recordUsage('subscription', { inputTokens: 1 }, 'usage-1')).toBe(true)
    expect(ledger.recordUsage('subscription', { inputTokens: 1 }, 'usage-2')).toBe(true)
    ledger.resize(1)
    expect(ledger.recordUsage('subscription', { inputTokens: 1 }, 'usage-1')).toBe(true)
  })

  it('limits receipt idempotency to the retained window', () => {
    const ledger = new Ledger(1)
    const first = { eventId: 'one', eventType: 'selected' as const, policyVersion: 'p1', occurredAt: '1970-01-01T00:00:00.000Z', candidateIdentity: 'coding/free' }
    expect(ledger.appendReceipt(first)).toBe('appended')
    expect(ledger.appendReceipt({ ...first, eventId: 'two' })).toBe('appended')
    expect(ledger.appendReceipt(first)).toBe('appended')
  })
})
