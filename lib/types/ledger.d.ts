import type { LedgerEntry, RouteDecision, UsageTotals } from './types.ts';
export declare class Ledger {
    private readonly limit;
    private readonly entries;
    private readonly byTier;
    constructor(limit: number);
    append(agentId: string, decision: RouteDecision, candidateCount: number, reason: LedgerEntry['reason'], failureCode?: string): LedgerEntry;
    recordUsage(tier: string, usage: Partial<UsageTotals>): void;
    snapshot(): {
        entries: LedgerEntry[];
        byTier: Record<string, UsageTotals>;
    };
}
//# sourceMappingURL=ledger.d.ts.map