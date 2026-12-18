import { type JSX } from 'react';
import { type LocalCatalog } from './catalog';
export type SourceTier = 'free' | 'subscription' | 'unlimited' | 'quota' | 'payg' | 'paid' | 'manual' | 'emergency';
export declare const SOURCE_TIERS: SourceTier[];
export type ScheduleAction = 'deprioritize' | 'block';
export type SchedulePreset = 'cn-deepseek-peak';
export type BudgetAction = 'block' | 'warn';
export type PersistenceConfig = {
    path?: string;
};
export type SourceScheduleConfig = {
    preset?: SchedulePreset;
    action?: ScheduleAction;
    peakPriority?: number;
    windows?: Array<{
        days?: number[];
        start: string;
        end: string;
        timezone?: string;
    }>;
    holidays?: string[];
    workdays?: string[];
};
type ModelRouteConfig = {
    model: string;
    reasoningEffort?: string;
};
export type SourceConfig = {
    id: string;
    provider: string;
    name?: string;
    tier: SourceTier;
    priority: number;
    enabled?: boolean;
    autoEligible?: boolean;
    schedule?: SourceScheduleConfig;
    sessionPinHeader?: string;
};
export type ProfileConfig = {
    id: string;
    enabled?: boolean;
    keywords: string[];
    reasoningEffort?: string;
    modelBySource: Record<string, string | ModelRouteConfig>;
    sticky?: boolean;
    escalateTo?: string;
    escalateAfterFailures?: number;
    escalateKeywords?: string[];
};
export type QuotaRouterConfig = {
    enabled?: boolean;
    matchCase?: boolean;
    transientFailureThreshold?: number;
    cooldownMs?: number;
    stableCooldownMs?: number;
    ledgerLimit?: number;
    allowPaidFallback?: boolean;
    sessionCacheAffinity?: boolean;
    notifyOnSwitch?: boolean;
    dailyTokenBudget?: Record<string, number>;
    budgetAction?: BudgetAction;
    budgetTimezone?: string;
    persistence?: PersistenceConfig;
    sources?: SourceConfig[];
    profiles?: ProfileConfig[];
};
export type Snapshot = {
    namespace: string;
    value: QuotaRouterConfig;
    base?: Partial<QuotaRouterConfig>;
    user?: Partial<QuotaRouterConfig>;
    revision: number;
    writable: boolean;
};
export interface SettingsCatalog {
    getSnapshot(): {
        catalog?: LocalCatalog;
        error?: string;
    };
    refresh(): Promise<void>;
    subscribe(listener: () => void): () => void;
}
type SettingsProps = {
    catalog: SettingsCatalog;
};
export type Draft = Required<Pick<QuotaRouterConfig, 'enabled' | 'matchCase' | 'transientFailureThreshold' | 'cooldownMs' | 'stableCooldownMs' | 'ledgerLimit' | 'allowPaidFallback' | 'sessionCacheAffinity' | 'notifyOnSwitch' | 'dailyTokenBudget' | 'budgetAction' | 'budgetTimezone' | 'sources' | 'profiles'>> & {
    persistence?: PersistenceConfig;
} & Record<string, unknown>;
export declare function normalizeConfig(config: QuotaRouterConfig): Draft;
export declare function trimConfig(draft: Draft): Draft;
export declare function eligibility(source: SourceConfig, allowPaidFallback: boolean): {
    automatic: boolean;
    reason: string;
    tone: 'safe' | 'warning' | 'muted';
};
export declare function configErrors(draft: Draft): string[];
export declare function projectedChains(draft: Draft): Array<{
    profile: ProfileConfig;
    candidates: Array<{
        source: SourceConfig;
        model: string;
        reasoningEffort: string;
        status: ReturnType<typeof eligibility>;
    }>;
}>;
export declare function changedUserConfig(snapshot: Snapshot, draft: Draft): QuotaRouterConfig;
export declare function QuotaRouterSettings({ catalog: catalogSource }: SettingsProps): JSX.Element;
export {};
//# sourceMappingURL=Settings.d.ts.map