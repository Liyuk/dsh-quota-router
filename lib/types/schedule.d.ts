import type { ResolvedCandidate, ResolvedProfile, SourceScheduleConfig } from './types.ts';
export declare function isInPeakWindow(schedule: SourceScheduleConfig | undefined, now?: number): boolean;
export declare function isScheduleBlocked(candidate: ResolvedCandidate, now?: number): boolean;
export declare function effectiveCandidatePriority(candidate: ResolvedCandidate, now?: number): number;
export declare function effectiveCandidateOrder(profile: ResolvedProfile, now?: number): ResolvedCandidate[];
//# sourceMappingURL=schedule.d.ts.map