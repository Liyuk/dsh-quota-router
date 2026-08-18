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
    const snapshot = ledger.snapshot()
    expect(snapshot.entries).toHaveLength(2)
    expect(snapshot.entries[0]?.reason).toBe('fallback')
    expect(snapshot.byTier.subscription).toEqual({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 0, reasoningTokens: 0 })
  })
})
