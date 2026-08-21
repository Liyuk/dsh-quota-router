import { createHash } from 'node:crypto';
const UNDEFINED = Object.freeze({ $undefined: true });
function normalize(value, seen) {
    if (value === undefined)
        return UNDEFINED;
    if (value === null || typeof value === 'boolean' || typeof value === 'string')
        return value;
    if (typeof value === 'number') {
        if (!Number.isFinite(value))
            throw new TypeError('fingerprint values must contain finite numbers');
        return Object.is(value, -0) ? 0 : value;
    }
    if (seen.has(value))
        throw new TypeError('fingerprint values must not contain cycles');
    seen.add(value);
    try {
        if (Array.isArray(value))
            return value.map((item) => normalize(item, seen));
        const objectValue = value;
        return Object.fromEntries(Object.keys(objectValue).sort().map((key) => [key, normalize(objectValue[key], seen)]));
    }
    finally {
        seen.delete(value);
    }
}
export function stableStringify(value) {
    return JSON.stringify(normalize(value, new Set()));
}
export function createFingerprint(value) {
    return createHash('sha256').update(stableStringify(value)).digest('hex');
}
export function createRouteFingerprint(snapshot) {
    return createFingerprint({
        policyVersion: snapshot.policyVersion,
        policyFingerprint: snapshot.policyFingerprint,
        profileId: snapshot.profileId,
        candidateIndex: snapshot.candidateIndex,
        candidateIdentity: snapshot.candidateIdentity,
        selection: {
            provider: snapshot.selection.provider,
            model: snapshot.selection.model,
            reasoningEffort: snapshot.selection.reasoningEffort,
        },
        sourceTier: snapshot.sourceTier,
        host: snapshot.host,
        health: snapshot.health,
    });
}
//# sourceMappingURL=fingerprint.js.map