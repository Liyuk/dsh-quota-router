import type { FailureInfo } from './types.ts';
/**
 * Task-aware subtask routing (docs/task-aware-routing-plan.md).
 *
 * This module is the policy layer only: it consumes explicit subtask metadata
 * and published model policies, and never re-derives task class from message
 * keywords. The existing v0.1 source/profile wiring stays untouched.
 */
export type TaskClass = 'default' | 'simple' | 'coding' | 'planning' | 'analysis' | 'research' | 'writing' | 'review';
export type Complexity = 'low' | 'medium' | 'high';
export type Precision = 'normal' | 'high' | 'critical';
export type CapabilityTier = 'economy' | 'balanced' | 'strong' | 'critical';
export type FallbackMode = 'auto' | 'manual' | 'none';
export type UncertaintyPolicy = 'conservative' | 'manual' | 'default';
export interface ModelPolicyConfig {
    taskClass: TaskClass;
    complexity: Complexity;
    precision: Precision;
    capabilityFloor: CapabilityTier;
    primary: string;
    fallback?: string[];
    fallbackMode?: FallbackMode;
    policyVersion?: string;
}
export type ModelPoliciesConfig = Record<string, ModelPolicyConfig>;
export interface ResolvedModelPolicy {
    policyId: string;
    taskClass: TaskClass;
    complexity: Complexity;
    precision: Precision;
    capabilityFloor: CapabilityTier;
    candidates: string[];
    fallbackMode: FallbackMode;
    policyVersion?: string;
}
export interface SubtaskRouteRequest {
    taskId: string;
    subtaskId: string;
    contractVersion: string;
    contractHash: string;
    taskClass: TaskClass;
    complexity: Complexity;
    precision: Precision;
    classificationConfidence?: number;
    classificationSource?: 'user' | 'planner' | 'rule' | 'inferred';
    uncertaintyPolicy?: UncertaintyPolicy;
    allowedModels?: string[];
    preferredModel?: string;
    fallbackMode?: FallbackMode;
    policyVersion?: string;
    benchmarkVersion?: string;
}
export type LeaseStatus = 'active' | 'retrying' | 'fallback' | 'completed' | 'failed';
export interface SubtaskModelLease {
    leaseId: string;
    taskId: string;
    subtaskId: string;
    policyId: string;
    policyVersion?: string;
    selectedModel: string;
    fallbackModels: string[];
    fallbackIndex: number;
    contractVersion: string;
    contractHash: string;
    capabilityFloor: CapabilityTier;
    fallbackMode: FallbackMode;
    status: LeaseStatus;
    createdAt: number;
    updatedAt: number;
}
export type RouteErrorCode = 'invalid-subtask-contract' | 'ambiguous-classification' | 'no-compatible-model' | 'preferred-model-not-allowed' | 'lease-contract-mismatch' | 'manual-intervention-required';
export type SubtaskRouteResult = {
    ok: true;
    lease: SubtaskModelLease;
    reused: boolean;
} | {
    ok: false;
    code: RouteErrorCode;
    message: string;
};
export type SubtaskFailureResult = {
    action: 'retry';
    lease: SubtaskModelLease;
} | {
    action: 'fallback';
    lease: SubtaskModelLease;
} | {
    action: 'failed';
    code: 'manual-intervention-required' | 'candidates-exhausted';
} | {
    action: 'ignored';
};
export interface RouteOutcome {
    taskId: string;
    subtaskId: string;
    leaseId?: string;
    status: 'accepted' | 'quality-failed' | 'needs-replan' | 'failed';
    rework?: boolean;
    reason?: string;
    at: number;
}
export type RouteTelemetryType = 'route-requested' | 'route-selected' | 'route-retried' | 'route-fallback' | 'route-completed' | 'route-failed' | 'route-outcome-linked';
export interface RouteTelemetryEvent {
    eventId: string;
    at: number;
    type: RouteTelemetryType;
    taskId?: string;
    subtaskId?: string;
    leaseId?: string;
    policyId?: string;
    policyVersion?: string;
    contractVersion?: string;
    contractHash?: string;
    taskClass?: TaskClass;
    complexity?: Complexity;
    precision?: Precision;
    classificationConfidence?: number;
    classificationSource?: string;
    model?: string;
    candidateIndex?: number;
    reason?: string;
    failureCode?: string;
    outcome?: RouteOutcome['status'];
}
export interface SubtaskRouterStats {
    route_requests: number;
    primary_selections: number;
    primary_successes: number;
    retry_count: number;
    fallback_count: number;
    fallback_recovery_count: number;
    no_compatible_model_count: number;
    manual_intervention_count: number;
    quality_failed_count: number;
}
export interface SubtaskRouterOptions {
    policies: ModelPoliciesConfig;
    /** Same-route transient failures tolerated before the chain advances. */
    transientFailureThreshold?: number;
    /** Native DSH model-catalog check; candidates failing it never enter a lease. */
    isModelAvailable?: (model: string) => boolean;
    onEvent?: (event: RouteTelemetryEvent) => void;
    now?: () => number;
}
export declare function resolveModelPolicies(raw: ModelPoliciesConfig): ResolvedModelPolicy[];
export declare class SubtaskRouter {
    private policies;
    private readonly leases;
    private readonly activeBySubtask;
    private readonly transientFailures;
    private readonly threshold;
    private readonly isModelAvailable;
    private readonly onEvent;
    private readonly now;
    private leaseSequence;
    private eventSequence;
    private readonly counters;
    constructor(options: SubtaskRouterOptions);
    /** Live policy updates apply to new leases only; active leases stay frozen. */
    updatePolicies(raw: ModelPoliciesConfig): void;
    route(request: SubtaskRouteRequest): SubtaskRouteResult;
    reportFailure(leaseId: string, failure: FailureInfo): SubtaskFailureResult;
    reportSuccess(leaseId: string): SubtaskModelLease | undefined;
    complete(leaseId: string): SubtaskModelLease | undefined;
    reportOutcome(outcome: RouteOutcome): boolean;
    getLease(leaseId: string): SubtaskModelLease | undefined;
    stats(): SubtaskRouterStats;
    private matchPolicy;
    private conservativeUpgrade;
    private reject;
    private requestFields;
    private leaseFields;
    private snapshot;
    private emit;
}
//# sourceMappingURL=subtask.d.ts.map