export type SourceTier = 'free' | 'subscription' | 'unlimited' | 'quota' | 'payg' | 'paid' | 'manual' | 'emergency';
export interface RouteTarget {
    provider: string;
    model: string;
    reasoningEffort?: string;
}
export interface ModelRouteConfig {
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
    /** Enables automatic routing for non-paid sources by default; paid sources additionally require allowPaidFallback. */
    autoEligible?: boolean;
}
/** A task profile maps each source to the model to use on that source. */
export interface ProfileConfig {
    id: string;
    enabled?: boolean;
    keywords: string[];
    /** source id → the model/route to use on that source for this task. */
    modelBySource: Record<string, string | ModelRouteConfig>;
    /** Optional default applied to string mappings and mappings without an override. */
    reasoningEffort?: string;
}
export interface QuotaRouterConfig {
    enabled?: boolean;
    matchCase?: boolean;
    transientFailureThreshold?: number;
    cooldownMs?: number;
    ledgerLimit?: number;
    /** Explicitly permit automatic selection of sources marked paid. Defaults to false. */
    allowPaidFallback?: boolean;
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
    reasoningEffort?: string;
    /** For each declared source, the resolved candidate in source-priority order. */
    candidates: ResolvedCandidate[];
}
export interface ResolvedQuotaRouterConfig {
    enabled: boolean;
    matchCase: boolean;
    transientFailureThreshold: number;
    cooldownMs: number;
    ledgerLimit: number;
    allowPaidFallback: boolean;
    sources: ResolvedSource[];
    profiles: ResolvedProfile[];
}
export interface RouteDecision {
    profileId: string;
    /** Index into the profile's candidates (which are already in source-priority order). */
    candidateIndex: number;
    selection: RouteTarget;
    sourceTier: SourceTier;
    /** Stable policy identity for diagnostics and receipts. */
    policyVersion?: string;
    /** Stable profile/source identity for diagnostics and receipts. */
    candidateIdentity?: string;
    /** Deterministic fingerprint of policy, candidate, route, validation and health facts. */
    routeDecisionFingerprint?: string;
    /** DSH turn identity when available. */
    turn?: string | number;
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
export interface CooldownEntry {
    at: number;
    route: string;
    until: number;
    state: 'opened' | 'ended';
    agentId?: string;
    profileId?: string;
    candidateIndex?: number;
    failureCode?: string;
}
export interface UsageTotals {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    reasoningTokens: number;
}
export type RouteReceiptType = 'selected' | 'retried' | 'fallback' | 'cooldown' | 'completed' | 'failed';
export type ContextObservationStatus = 'unknown' | 'present' | 'absent';
export interface RouteReceipt {
    eventId: string;
    eventType: RouteReceiptType;
    policyVersion: string;
    policyFingerprint?: string;
    occurredAt: string;
    sequence?: number;
    agentId?: string;
    sessionId?: string;
    turnId?: string | number;
    taskId?: string;
    subtaskId?: string;
    profileId?: string;
    candidateIndex?: number;
    candidateIdentity?: string;
    route?: RouteTarget;
    sourceTier?: SourceTier;
    routeDecisionFingerprint?: string;
    failureCode?: string;
    outcome?: 'accepted' | 'quality-failed' | 'needs-replan' | 'failed';
    usage?: Partial<UsageTotals>;
    /** @deprecated use eventType and occurredAt. */
    type?: RouteReceiptType;
    /** @deprecated use occurredAt. */
    at?: number;
}
export interface RouteReceiptSnapshot {
    receipts: RouteReceipt[];
    deduplicated: number;
    conflicts: number;
}
export type SessionReceiptStatus = 'active' | 'completed' | 'failed' | 'fallback' | 'unknown';
export interface SessionReceiptTurn {
    turnId: string;
    profileId?: string;
    events: RouteReceipt[];
    status: SessionReceiptStatus;
    firstRoute?: string;
    finalRoute?: string;
}
export interface SessionReceiptSnapshot {
    sessionId: string;
    policyVersion?: string;
    policyFingerprint?: string;
    receipts: RouteReceipt[];
    turns: SessionReceiptTurn[];
    summary: {
        turns: number;
        selected: number;
        retries: number;
        fallbacks: number;
        cooldowns: number;
        completed: number;
        failed: number;
    };
    usageByTier: Record<string, UsageTotals>;
    completeness: 'complete-in-process' | 'truncated' | 'not-available';
    droppedReceipts: number;
    deduplicated: number;
    conflicts: number;
}
//# sourceMappingURL=types.d.ts.map