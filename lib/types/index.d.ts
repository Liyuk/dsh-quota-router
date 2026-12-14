import type { Context } from '@deepseek-ai/cordis';
import type { SettingsNamespace } from '@deepseek-ai/dsh-settings';
import { Config, resolveConfig } from './config.ts';
import type { QuotaRouterConfig } from './types.ts';
export declare const name = "@liyuk/dsh-quota-router";
export declare const QUOTA_ROUTER_SETTINGS_NAMESPACE: SettingsNamespace;
export { Config, resolveConfig };
export { BudgetTracker } from './budget.ts';
export type { BudgetCheckResult, BudgetSnapshot, BudgetTrackerOptions } from './budget.ts';
export { createFingerprint, createRouteFingerprint, stableStringify } from './fingerprint.ts';
export type { FingerprintValue, RouteFingerprintSnapshot } from './fingerprint.ts';
export { effectiveCandidateOrder, effectiveCandidatePriority, isInPeakWindow, isScheduleBlocked } from './schedule.ts';
export { resolveModelPolicies, SubtaskRouter } from './subtask.ts';
export type { CapabilityTier, Complexity, FallbackMode, LeaseStatus, ModelPoliciesConfig, ModelPolicyConfig, Precision, ResolvedModelPolicy, RouteErrorCode, RouteOutcome, RouteTelemetryEvent, RouteTelemetryType, SubtaskFailureResult, SubtaskModelLease, SubtaskRouteRequest, SubtaskRouteResult, SubtaskRouterOptions, SubtaskRouterStats, TaskClass, UncertaintyPolicy, } from './subtask.ts';
export type { BudgetAction, CooldownEntry, ContextObservationStatus, DecisionReason, FailureInfo, FailureKind, LedgerEntry, ModelRouteConfig, PersistenceConfig, ProfileConfig, QuotaRouterConfig, ResolvedCandidate, ResolvedProfile, ResolvedQuotaRouterConfig, ResolvedSource, RouteDecision, RouteReceipt, RouteReceiptSnapshot, RouteReceiptType, RouteTarget, ScheduleAction, SchedulePreset, ScheduleWindowConfig, SessionReceiptSnapshot, SessionReceiptStatus, SessionReceiptTurn, SourceConfig, SourceScheduleConfig, SourceTier, UsageTotals, } from './types.ts';
export declare const inject: string[];
/**
 * Multi-source candidate-chain policy for DSH. It deliberately owns no
 * provider/credential/retry adapter; it only chooses among DSH-native routes.
 */
export declare function apply(ctx: Context, rawConfig?: QuotaRouterConfig): () => void;
//# sourceMappingURL=index.d.ts.map