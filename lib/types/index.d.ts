import type { Context } from '@deepseek-ai/cordis';
import { Config, resolveConfig } from './config.ts';
import type { QuotaRouterConfig } from './types.ts';
export declare const name = "@liyuk/dsh-quota-router";
export declare const QUOTA_ROUTER_SETTINGS_NAMESPACE: import("@deepseek-ai/dsh-settings").SettingsNamespace;
export { Config, resolveConfig };
export { createFingerprint, createRouteFingerprint, stableStringify } from './fingerprint.ts';
export type { FingerprintValue, RouteFingerprintSnapshot } from './fingerprint.ts';
export { resolveModelPolicies, SubtaskRouter } from './subtask.ts';
export type { CapabilityTier, Complexity, FallbackMode, LeaseStatus, ModelPoliciesConfig, ModelPolicyConfig, Precision, ResolvedModelPolicy, RouteErrorCode, RouteOutcome, RouteTelemetryEvent, RouteTelemetryType, SubtaskFailureResult, SubtaskModelLease, SubtaskRouteRequest, SubtaskRouteResult, SubtaskRouterOptions, SubtaskRouterStats, TaskClass, UncertaintyPolicy, } from './subtask.ts';
export type { CooldownEntry, ContextObservationStatus, DecisionReason, FailureInfo, FailureKind, LedgerEntry, ModelRouteConfig, ProfileConfig, QuotaRouterConfig, ResolvedCandidate, ResolvedProfile, ResolvedQuotaRouterConfig, ResolvedSource, RouteDecision, RouteReceipt, RouteReceiptSnapshot, RouteReceiptType, RouteTarget, SessionReceiptSnapshot, SessionReceiptStatus, SessionReceiptTurn, SourceConfig, SourceTier, UsageTotals, } from './types.ts';
export declare const inject: string[];
/**
 * Multi-source candidate-chain policy for DSH. It deliberately owns no
 * provider/credential/retry adapter; it only chooses among DSH-native routes.
 */
export declare function apply(ctx: Context, rawConfig?: QuotaRouterConfig): () => void;
//# sourceMappingURL=index.d.ts.map