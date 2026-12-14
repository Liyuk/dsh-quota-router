import { type JSX } from 'react';
import { type LocalCatalog } from './catalog';
export type SourceTier = 'free' | 'subscription' | 'unlimited' | 'quota' | 'payg' | 'paid' | 'manual' | 'emergency';
export declare const SOURCE_TIERS: SourceTier[];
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
};
export type ProfileConfig = {
    id: string;
    enabled?: boolean;
    keywords: string[];
    reasoningEffort?: string;
    modelBySource: Record<string, string | ModelRouteConfig>;
};
export type QuotaRouterConfig = {
    enabled?: boolean;
    matchCase?: boolean;
    transientFailureThreshold?: number;
    cooldownMs?: number;
    ledgerLimit?: number;
    allowPaidFallback?: boolean;
    sources?: SourceConfig[];
    profiles?: ProfileConfig[];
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
type Draft = Required<Pick<QuotaRouterConfig, 'enabled' | 'matchCase' | 'transientFailureThreshold' | 'cooldownMs' | 'ledgerLimit' | 'allowPaidFallback' | 'sources' | 'profiles'>> & Record<string, unknown>;
export declare function normalizeConfig(config: QuotaRouterConfig): Draft;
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
export declare function QuotaRouterSettings({ catalog: catalogSource }: SettingsProps): JSX.Element;
export {};
//# sourceMappingURL=Settings.d.ts.map