import type { FailureInfo, FailureKind, ResolvedCandidate, ResolvedProfile, RouteDecision, RouteTarget } from './types.ts';
type CandidateBlocked = (candidate: ResolvedCandidate, index: number) => boolean;
export declare function selectionEquals(a: RouteTarget, b: RouteTarget): boolean;
export declare function matchProfile(profiles: readonly ResolvedProfile[], message: string, matchCase: boolean): ResolvedProfile | undefined;
export declare function classifyFailure(failure: FailureInfo): FailureKind;
export declare function routeKey(target: RouteTarget): string;
export declare function chooseCandidate(profile: ResolvedProfile, fromIndex: number, isBlocked: CandidateBlocked): {
    index: number;
    candidate: ResolvedCandidate;
} | undefined;
export declare function initialDecision(profile: ResolvedProfile, isBlocked: CandidateBlocked, turn?: string | number): RouteDecision | undefined;
export declare function nextDecision(profile: ResolvedProfile, current: RouteDecision, isBlocked: CandidateBlocked, turn?: string | number): RouteDecision | undefined;
export {};
//# sourceMappingURL=router.d.ts.map