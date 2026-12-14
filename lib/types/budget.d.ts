import type { BudgetAction, ResolvedCandidate } from './types.ts';
export interface BudgetTrackerOptions {
    limits?: Record<string, number>;
    action?: BudgetAction;
    timezone?: string;
    persistencePath?: string | undefined;
    onError?: ((error: unknown) => void) | undefined;
}
export interface BudgetCheckResult {
    exceeded: boolean;
    key?: string;
    used?: number;
    limit?: number;
}
export interface BudgetSnapshot {
    day: string;
    timezone: string;
    action: BudgetAction;
    bySource: Record<string, number>;
    byTier: Record<string, number>;
    limits: Record<string, number>;
}
export declare class BudgetTracker {
    private readonly limits;
    private readonly action;
    private readonly timezone;
    private readonly persistencePath;
    private readonly onError;
    private readonly formatter;
    private readonly bySource;
    private readonly byTier;
    private dirEnsured;
    private writeQueue;
    constructor(options?: BudgetTrackerOptions);
    private dayKey;
    private addToDay;
    record(sourceId: string, tier: string, tokens: number, now?: number): void;
    check(candidate: Pick<ResolvedCandidate, 'sourceId' | 'sourceTier'>, now?: number): BudgetCheckResult;
    snapshot(now?: number): BudgetSnapshot;
    hydrate(now?: number): Promise<void>;
    flush(): Promise<void>;
}
//# sourceMappingURL=budget.d.ts.map