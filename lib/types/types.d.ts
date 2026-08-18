export type SourceTier = 'free' | 'subscription' | 'unlimited' | 'quota' | 'payg' | 'paid' | 'manual' | 'emergency';
export interface RouteTarget {
    provider: string;
    model: string;
    reasoningEffort?: string;
}
export interface CandidateConfig extends RouteTarget {
    sourceTier?: SourceTier;
    /** false prevents automatic selection while retaining the route in status output. */
    autoEligible?: boolean;
}
export interface ProfileConfig {
    id: string;
    enabled?: boolean;
    keywords: string[];
    candidates: CandidateConfig[];
}
export interface QuotaRouterConfig {
    enabled?: boolean;
    matchCase?: boolean;
    transientFailureThreshold?: number;
    cooldownMs?: number;
    ledgerLimit?: number;
    profiles?: ProfileConfig[];
}
export interface ResolvedCandidate extends RouteTarget {
    sourceTier: SourceTier;
    autoEligible: boolean;
}
export interface ResolvedProfile {
    id: string;
    enabled: boolean;
    keywords: string[];
    candidates: ResolvedCandidate[];
}
export interface ResolvedQuotaRouterConfig {
    enabled: boolean;
    matchCase: boolean;
    transientFailureThreshold: number;
    cooldownMs: number;
    ledgerLimit: number;
    profiles: ResolvedProfile[];
}
export interface RouteDecision {
    profileId: string;
    candidateIndex: number;
    selection: RouteTarget;
    sourceTier: SourceTier;
    /** DSH turn identity when available. */
    turn?: string;
}
export interface FailureInfo {
    code?: string;
    status?: number;
}
export type FailureKind = 'stable' | 'transient' | 'other';
export type DecisionReason = 'initial' | 'fallback' | 'cooldown' | 'manual';
export interface LedgerEntry {
    at: number;
    agentId: string;
    profileId: string;
    candidateIndex: number;
    candidateCount: number;
    selection: RouteTarget;
    sourceTier: SourceTier;
    reason: DecisionReason;
    failureCode?: string;
}
export interface UsageTotals {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    reasoningTokens: number;
}
//# sourceMappingURL=types.d.ts.map