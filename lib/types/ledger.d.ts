import type { CooldownEntry, LedgerEntry, RouteDecision, RouteReceipt, RouteReceiptSnapshot, SessionReceiptSnapshot, UsageTotals } from './types.ts';
type ReceiptAppendResult = 'appended' | 'duplicate' | 'conflict';
export declare class Ledger {
    private limit;
    private readonly entries;
    private readonly cooldowns;
    private readonly receipts;
    private readonly receiptKeys;
    private readonly receiptOrder;
    private readonly usageKeys;
    private readonly usageOrder;
    private byTier;
    private readonly bySession;
    private readonly observedSessions;
    private readonly sessionOrder;
    private readonly droppedBySession;
    private readonly deduplicatedBySession;
    private readonly conflictsBySession;
    private receiptSequence;
    private receiptDeduplicated;
    private receiptConflicts;
    constructor(limit: number);
    resize(limit: number): void;
    append(agentId: string, decision: RouteDecision, candidateCount: number, reason: LedgerEntry['reason'], failureCode?: string): LedgerEntry;
    appendReceipt(receipt: RouteReceipt): ReceiptAppendResult;
    recordCooldown(entry: Omit<CooldownEntry, 'at'>): CooldownEntry;
    recordUsage(tier: string, usage: Partial<UsageTotals>, eventId?: string, sessionId?: string): boolean;
    snapshot(): {
        entries: LedgerEntry[];
        cooldowns: CooldownEntry[];
        byTier: Record<string, UsageTotals>;
        receipts: RouteReceiptSnapshot;
    };
    snapshotForSession(sessionId: string): SessionReceiptSnapshot;
    private rememberUsageKey;
    private trimUsageKeys;
    private trimReceiptKeys;
    private markSession;
    private pruneSessionState;
    private trim;
}
export {};
//# sourceMappingURL=ledger.d.ts.map