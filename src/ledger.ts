import type { CooldownEntry, LedgerEntry, RouteDecision, UsageTotals } from './types.ts'

export class Ledger {
  private readonly entries: LedgerEntry[] = []
  private readonly cooldowns: CooldownEntry[] = []
  private readonly byTier = new Map<string, UsageTotals>()

  constructor(private limit: number) {}

  resize(limit: number): void {
    this.limit = limit
    this.trim(this.entries)
    this.trim(this.cooldowns)
  }

  append(agentId: string, decision: RouteDecision, candidateCount: number, reason: LedgerEntry['reason'], failureCode?: string): LedgerEntry {
    const entry: LedgerEntry = {
      at: Date.now(), agentId, profileId: decision.profileId, candidateIndex: decision.candidateIndex,
      candidateCount, selection: { ...decision.selection }, sourceTier: decision.sourceTier, reason,
      ...(failureCode === undefined ? {} : { failureCode }),
    }
    this.entries.push(entry)
    this.trim(this.entries)
    return entry
  }

  recordCooldown(entry: Omit<CooldownEntry, 'at'>): CooldownEntry {
    const recorded = { at: Date.now(), ...entry }
    this.cooldowns.push(recorded)
    this.trim(this.cooldowns)
    return recorded
  }

  recordUsage(tier: string, usage: Partial<UsageTotals>): void {
    const previous = this.byTier.get(tier) ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 }
    this.byTier.set(tier, {
      inputTokens: previous.inputTokens + (usage.inputTokens ?? 0),
      outputTokens: previous.outputTokens + (usage.outputTokens ?? 0),
      cacheReadTokens: previous.cacheReadTokens + (usage.cacheReadTokens ?? 0),
      cacheWriteTokens: previous.cacheWriteTokens + (usage.cacheWriteTokens ?? 0),
      reasoningTokens: previous.reasoningTokens + (usage.reasoningTokens ?? 0),
    })
  }

  snapshot(): { entries: LedgerEntry[]; cooldowns: CooldownEntry[]; byTier: Record<string, UsageTotals> } {
    return {
      entries: this.entries.map((entry) => ({ ...entry, selection: { ...entry.selection } })),
      cooldowns: this.cooldowns.map((entry) => ({ ...entry })),
      byTier: Object.fromEntries([...this.byTier].map(([tier, totals]) => [tier, { ...totals }])),
    }
  }

  private trim(entries: unknown[]): void {
    if (entries.length > this.limit) entries.splice(0, entries.length - this.limit)
  }
}
