export type RouteReceiptType = 'selected' | 'retried' | 'fallback' | 'cooldown' | 'completed' | 'failed';
export type ReceiptCompleteness = 'complete-in-process' | 'truncated' | 'not-available';
export interface ReceiptUsageTotals {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    reasoningTokens: number;
}
export interface ReceiptEvent {
    eventId: string;
    eventType: RouteReceiptType;
    occurredAt: string;
    profileId?: string;
    turnId?: string | number;
    route?: {
        provider: string;
        model: string;
        reasoningEffort?: string;
    };
    sourceTier?: string;
    failureCode?: string;
}
export interface ReceiptTurn {
    turnId: string;
    profileId?: string;
    events: ReceiptEvent[];
    status: 'active' | 'completed' | 'failed' | 'fallback' | 'unknown';
    firstRoute?: string;
    finalRoute?: string;
}
export interface SessionReceiptSnapshot {
    sessionId: string;
    policyVersion?: string;
    policyFingerprint?: string;
    receipts: ReceiptEvent[];
    turns: ReceiptTurn[];
    summary: {
        turns: number;
        selected: number;
        retries: number;
        fallbacks: number;
        cooldowns: number;
        completed: number;
        failed: number;
    };
    usageByTier: Record<string, ReceiptUsageTotals>;
    completeness: ReceiptCompleteness;
    droppedReceipts: number;
    deduplicated: number;
    conflicts: number;
}
export type ReceiptViewState = {
    status: 'loading';
    snapshot?: SessionReceiptSnapshot;
    error?: string;
} | {
    status: 'ready';
    snapshot: SessionReceiptSnapshot;
    error?: string;
} | {
    status: 'error';
    snapshot?: SessionReceiptSnapshot;
    error: string;
};
export interface SessionReceiptStore {
    getSnapshot(): ReceiptViewState;
    refresh(): Promise<void>;
    subscribe(listener: () => void): () => void;
    dispose(): void;
}
type ReceiptFetcher = (sessionId: string) => Promise<SessionReceiptSnapshot>;
export declare function createSessionReceiptStore(sessionId: string, fetcher?: ReceiptFetcher, pollMs?: number): SessionReceiptStore;
export {};
//# sourceMappingURL=receipt-store.d.ts.map