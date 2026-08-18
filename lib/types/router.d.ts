import type { FailureInfo, FailureKind, ResolvedCandidate, ResolvedProfile, RouteDecision, RouteTarget } from './types.ts';
export declare function selectionEquals(a: RouteTarget, b: RouteTarget): boolean;
export declare function matchProfile(profiles: readonly ResolvedProfile[], message: string, matchCase: boolean): ResolvedProfile | undefined;
export declare function classifyFailure(failure: FailureInfo): FailureKind;
export declare function routeKey(target: RouteTarget): string;
export declare function chooseCandidate(profile: ResolvedProfile, fromIndex: number, isCoolingDown: (candidate: ResolvedCandidate) => boolean): {
    index: number;
    candidate: ResolvedCandidate;
} | undefined;
export declare function initialDecision(profile: ResolvedProfile, isCoolingDown: (candidate: ResolvedCandidate) => boolean, turn?: string): RouteDecision | undefined;
export declare function nextDecision(profile: ResolvedProfile, current: RouteDecision, isCoolingDown: (candidate: ResolvedCandidate) => boolean, turn?: string): RouteDecision | undefined;
//# sourceMappingURL=router.d.ts.map