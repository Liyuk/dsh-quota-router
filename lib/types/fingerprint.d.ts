type JsonPrimitive = null | boolean | number | string;
export type FingerprintValue = JsonPrimitive | undefined | readonly FingerprintValue[] | {
    readonly [key: string]: FingerprintValue;
};
export declare function stableStringify(value: FingerprintValue): string;
export declare function createFingerprint(value: FingerprintValue): string;
export interface RouteFingerprintSnapshot {
    policyVersion: string;
    policyFingerprint?: string;
    profileId: string;
    candidateIndex: number;
    candidateIdentity: string;
    selection: {
        provider: string;
        model: string;
        reasoningEffort?: string;
    };
    sourceTier: string;
    host?: FingerprintValue;
    health?: FingerprintValue;
}
export declare function createRouteFingerprint(snapshot: RouteFingerprintSnapshot): string;
export {};
//# sourceMappingURL=fingerprint.d.ts.map