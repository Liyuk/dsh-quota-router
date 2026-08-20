import type { CooldownEntry, LedgerEntry, RouteDecision, UsageTotals } from './types.ts';
export declare class Ledger {
    private limit;
    private readonly entries;
    private readonly cooldowns;
    private readonly byTier;
    constructor(limit: number);
    resize(limit: number): void;
    append(agentId: string, decision: RouteDecision, candidateCount: number, reason: LedgerEntry['reason'], failureCode?: string): LedgerEntry;
    recordCooldown(entry: Omit<CooldownEntry, 'at'>): CooldownEntry;
    recordUsage(tier: string, usage: Partial<UsageTotals>): void;
    snapshot(): {
        entries: LedgerEntry[];
        cooldowns: CooldownEntry[];
        byTier: Record<string, UsageTotals>;
    };
    private trim;
}
//# sourceMappingURL=ledger.d.ts.map