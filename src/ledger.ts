import type { LedgerEntry, RouteDecision, UsageTotals } from './types.ts'

export class Ledger {
  private readonly entries: LedgerEntry[] = []
  private readonly byTier = new Map<string, UsageTotals>()

  constructor(private readonly limit: number) {}

  append(agentId: string, decision: RouteDecision, candidateCount: number, reason: LedgerEntry['reason'], failureCode?: string): LedgerEntry {
    const entry: LedgerEntry = {
      at: Date.now(), agentId, profileId: decision.profileId, candidateIndex: decision.candidateIndex,
      candidateCount, selection: { ...decision.selection }, sourceTier: decision.sourceTier, reason,
      ...(failureCode === undefined ? {} : { failureCode }),
    }
    this.entries.push(entry)
    if (this.entries.length > this.limit) this.entries.splice(0, this.entries.length - this.limit)
    return entry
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

  snapshot(): { entries: LedgerEntry[]; byTier: Record<string, UsageTotals> } {
    return { entries: this.entries.map((entry) => ({ ...entry, selection: { ...entry.selection } })), byTier: Object.fromEntries(this.byTier) }
  }
}
