export type SourceTier = 'free' | 'subscription' | 'unlimited' | 'quota' | 'payg' | 'paid' | 'manual' | 'emergency';
export type ScheduleAction = 'deprioritize' | 'block';
export type SchedulePreset = 'cn-deepseek-peak';
export type BudgetAction = 'block' | 'warn';
export interface PersistenceConfig {
    path?: string;
}
export interface ScheduleWindowConfig {
    /** 0 = Sunday .. 6 = Saturday. When omitted, matches every day. */
    days?: number[];
    /** Start time in 24h HH:MM format (00:00..23:59). */
    start: string;
    /** End time in 24h HH:MM format (00:00..23:59 or 24:00). */
    end: string;
    /** IANA timezone (defaults to UTC for custom windows). */
    timezone?: string;
}
export interface SourceScheduleConfig {
    preset?: SchedulePreset;
    windows?: ScheduleWindowConfig[];
    action?: ScheduleAction;
    peakPriority?: number;
    holidays?: string[];
    workdays?: string[];
}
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
    /** Optional peak-hour / time-window schedule for this source. */
    schedule?: SourceScheduleConfig;
    /** Optional HTTP header name used to forward a session-pinning identifier when sticky routing is active. */
    sessionPinHeader?: string;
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
    /** Override sessionCacheAffinity for this profile. */
    sticky?: boolean;
    /** Optional target profile ID to vertically escalate to on repeated/exhausted failures or escalateKeywords. */
    escalateTo?: string;
    /** Number of turn failures before escalating to escalateTo (defaults to 2 when escalateTo is set). */
    escalateAfterFailures?: number;
    /** Keywords that immediately trigger vertical escalation to escalateTo on pre-step. */
    escalateKeywords?: string[];
}
export interface QuotaRouterConfig {
    enabled?: boolean;
    matchCase?: boolean;
    transientFailureThreshold?: number;
    cooldownMs?: number;
    stableCooldownMs?: number;
    ledgerLimit?: number;
    /** Explicitly permit automatic selection of sources marked paid. Defaults to false. */
    allowPaidFallback?: boolean;
    /** Enable session-level prompt cache affinity (sticky routing) by default. */
    sessionCacheAffinity?: boolean;
    /** Daily token budgets (input + output) keyed by sourceId or SourceTier. */
    dailyTokenBudget?: Record<string, number>;
    /** Action to take when a daily token budget is exceeded ('block' | 'warn'). Defaults to 'block'. */
    budgetAction?: BudgetAction;
    /** IANA timezone for daily budget rollover. Defaults to 'UTC'. */
    budgetTimezone?: string;
    /** Optional JSONL persistence configuration for daily token budgets. */
    persistence?: PersistenceConfig;
    /** Log and emit a switch notice when routing falls back, cools down, or escalates. Defaults to false. */
    notifyOnSwitch?: boolean;
    sources?: SourceConfig[];
    profiles?: ProfileConfig[];
}
/** A route slot pinned to a specific source (spread of the profile's modelBySource). */
export interface ResolvedCandidate extends RouteTarget {
    sourceId: string;
    sourceTier: SourceTier;
    priority: number;
    autoEligible: boolean;
    schedule?: SourceScheduleConfig;
    sessionPinHeader?: string;
}
export interface ResolvedSource {
    id: string;
    provider: string;
    name: string;
    tier: SourceTier;
    priority: number;
    enabled: boolean;
    autoEligible: boolean;
    schedule?: SourceScheduleConfig;
    sessionPinHeader?: string;
}
export interface ResolvedProfile {
    id: string;
    enabled: boolean;
    keywords: string[];
    reasoningEffort?: string;
    sticky?: boolean;
    escalateTo?: string;
    escalateAfterFailures?: number;
    escalateKeywords?: string[];
    /** For each declared source, the resolved candidate in source-priority order. */
    candidates: ResolvedCandidate[];
}
export interface ResolvedQuotaRouterConfig {
    enabled: boolean;
    matchCase: boolean;
    transientFailureThreshold: number;
    cooldownMs: number;
    stableCooldownMs: number;
    ledgerLimit: number;
    allowPaidFallback: boolean;
    sessionCacheAffinity: boolean;
    dailyTokenBudget: Record<string, number>;
    budgetAction: BudgetAction;
    budgetTimezone: string;
    persistence?: PersistenceConfig;
    notifyOnSwitch: boolean;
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
    message?: string;
    status?: number;
    retryAfterMs?: number;
    headers?: Record<string, string | undefined>;
}
export type FailureKind = 'stable' | 'transient' | 'other';
export type DecisionReason = 'initial' | 'fallback' | 'cooldown' | 'manual' | 'escalated';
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
export type RouteReceiptType = 'selected' | 'retried' | 'fallback' | 'cooldown' | 'completed' | 'failed' | 'refused' | 'escalated';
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
        escalations?: number;
        completed: number;
        failed: number;
        refusals?: number;
    };
    usageByTier: Record<string, UsageTotals>;
    completeness: 'complete-in-process' | 'truncated' | 'not-available';
    droppedReceipts: number;
    deduplicated: number;
    conflicts: number;
}
//# sourceMappingURL=types.d.ts.map