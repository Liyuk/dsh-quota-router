const STABLE_CODES = new Set([
    'QUOTA', 'INSUFFICIENT_BALANCE', 'AUTH', 'UNAUTHORIZED', 'FORBIDDEN',
    'INVALID_CREDENTIAL', 'MISSING_CREDENTIAL', 'REJECTED',
]);
const TRANSIENT_CODES = new Set(['RATE_LIMIT', 'TIMEOUT', 'SERVER', 'TRANSPORT', 'EMPTY_RESPONSE']);
export function selectionEquals(a, b) {
    return a.provider === b.provider && a.model === b.model && (a.reasoningEffort ?? '') === (b.reasoningEffort ?? '');
}
export function matchProfile(profiles, message, matchCase) {
    if (message.length === 0)
        return undefined;
    const haystack = matchCase ? message : message.toLowerCase();
    for (const profile of profiles) {
        if (!profile.enabled)
            continue;
        if (profile.keywords.some((keyword) => haystack.includes(matchCase ? keyword : keyword.toLowerCase())))
            return profile;
    }
    return undefined;
}
export function classifyFailure(failure) {
    const code = failure.code?.toUpperCase() ?? '';
    if (STABLE_CODES.has(code) || failure.status === 401 || failure.status === 403)
        return 'stable';
    if (TRANSIENT_CODES.has(code) || failure.status === 429 || (failure.status !== undefined && failure.status >= 500 && failure.status <= 599))
        return 'transient';
    return 'other';
}
export function routeKey(target) {
    return JSON.stringify([target.provider, target.model, target.reasoningEffort ?? '']);
}
export function chooseCandidate(profile, fromIndex, isBlocked) {
    for (let index = Math.max(0, fromIndex); index < profile.candidates.length; index += 1) {
        const candidate = profile.candidates[index];
        if (candidate !== undefined && candidate.autoEligible && !isBlocked(candidate, index))
            return { index, candidate };
    }
    return undefined;
}
export function initialDecision(profile, isBlocked, turn) {
    const hit = chooseCandidate(profile, 0, isBlocked);
    if (hit === undefined)
        return undefined;
    return {
        profileId: profile.id,
        candidateIndex: hit.index,
        selection: { provider: hit.candidate.provider, model: hit.candidate.model, ...(hit.candidate.reasoningEffort === undefined ? {} : { reasoningEffort: hit.candidate.reasoningEffort }) },
        sourceTier: hit.candidate.sourceTier,
        ...(turn === undefined ? {} : { turn }),
    };
}
export function nextDecision(profile, current, isBlocked, turn) {
    const hit = chooseCandidate(profile, current.candidateIndex + 1, isBlocked);
    if (hit === undefined)
        return undefined;
    return {
        profileId: profile.id,
        candidateIndex: hit.index,
        selection: { provider: hit.candidate.provider, model: hit.candidate.model, ...(hit.candidate.reasoningEffort === undefined ? {} : { reasoningEffort: hit.candidate.reasoningEffort }) },
        sourceTier: hit.candidate.sourceTier,
        ...(turn === undefined ? {} : { turn }),
    };
}
//# sourceMappingURL=router.js.map