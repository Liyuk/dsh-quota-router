export type SourceTier = 'free' | 'subscription' | 'unlimited' | 'quota' | 'payg' | 'paid' | 'manual' | 'emergency';
export interface RouteTarget {
    provider: string;
    model: string;
    reasoningEffort?: string;
}
/** One cost source on the global priority source-chain. */
export interface SourceConfig {
    id: string;
    /** The DSH provider id this source maps to. */
    provider: string;
    /** Human-facing label (defaults to id). */
    name?: string;
    tier: SourceTier;
    /** Lower = higher priority (tried first). 1 is most preferred. */
    priority: number;
    /** false turns off this source (never auto-selected, kept for manual/status). */
    enabled?: boolean;
    /** false (manual/paid) prevents automatic selection while keeping it in status. */
    autoEligible?: boolean;
}
/** A task profile maps each source to the model to use on that source. */
export interface ProfileConfig {
    id: string;
    enabled?: boolean;
    keywords: string[];
    /** source id → the model/route to use on that source for this task. */
    modelBySource: Record<string, string | RouteTarget>;
    /** Optional per-profile default; falls back to profile key when omitted. */
    reasoningEffort?: string;
}
export interface QuotaRouterConfig {
    enabled?: boolean;
    matchCase?: boolean;
    transientFailureThreshold?: number;
    cooldownMs?: number;
    ledgerLimit?: number;
    sources?: SourceConfig[];
    profiles?: ProfileConfig[];
}
/** A route slot pinned to a specific source (spread of the profile's modelBySource). */
export interface ResolvedCandidate extends RouteTarget {
    sourceId: string;
    sourceTier: SourceTier;
    autoEligible: boolean;
}
export interface ResolvedSource {
    id: string;
    provider: string;
    name: string;
    tier: SourceTier;
    priority: number;
    enabled: boolean;
    autoEligible: boolean;
}
export interface ResolvedProfile {
    id: string;
    enabled: boolean;
    keywords: string[];
    /** For each available source, the resolved candidate to use (in source-priority order). */
    candidates: ResolvedCandidate[];
}
export interface ResolvedQuotaRouterConfig {
    enabled: boolean;
    matchCase: boolean;
    transientFailureThreshold: number;
    cooldownMs: number;
    ledgerLimit: number;
    sources: ResolvedSource[];
    profiles: ResolvedProfile[];
}
export interface RouteDecision {
    profileId: string;
    /** Index into the profile's candidates (which are already in source-priority order). */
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