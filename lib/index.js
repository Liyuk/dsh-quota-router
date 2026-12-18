import { installModelSelection } from '@deepseek-ai/dsh-agent';
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { resolveTarget } from "./catalog.js";
import { BudgetTracker } from "./budget.js";
import { Config, resolveConfig } from "./config.js";
import { Ledger } from "./ledger.js";
import { createFingerprint, createRouteFingerprint } from "./fingerprint.js";
import { classifyFailure, initialDecision, isRefusalFailure, matchProfile, nextDecision, resolveCooldownMs, routeKey } from "./router.js";
import { effectiveCandidateOrder, isInPeakWindow, isScheduleBlocked } from "./schedule.js";
import { QUOTA_ROUTER_NAMESPACE } from "./shared.js";
import { registerBundledSkill } from "./skill.js";
import { installQuotaRouterWeb } from "./web.js";
const VALIDATION_TIMEOUT_MS = 10_000;
async function resolveWithinTimeout(llm, target, signal) {
    const controller = new AbortController();
    let timeout;
    const deadline = new Promise((_resolve, reject) => {
        timeout = setTimeout(() => {
            controller.abort();
            reject(new Error(`native route validation timed out after ${VALIDATION_TIMEOUT_MS}ms`));
        }, VALIDATION_TIMEOUT_MS);
    });
    try {
        return await awaitAbortable(Promise.race([resolveTarget(llm, target, controller.signal), deadline]), signal);
    }
    finally {
        if (timeout !== undefined)
            clearTimeout(timeout);
    }
}
async function awaitAbortable(promise, signal) {
    if (signal === undefined)
        return promise;
    if (signal.aborted)
        throw signal.reason instanceof Error ? signal.reason : new Error('operation aborted');
    let removeAbortListener;
    const aborted = new Promise((_resolve, reject) => {
        const onAbort = () => reject(signal.reason instanceof Error ? signal.reason : new Error('operation aborted'));
        signal.addEventListener('abort', onAbort, { once: true });
        removeAbortListener = () => signal.removeEventListener('abort', onAbort);
    });
    try {
        return await Promise.race([promise, aborted]);
    }
    finally {
        removeAbortListener?.();
    }
}
export const name = '@liyuk/dsh-quota-router';
export const QUOTA_ROUTER_SETTINGS_NAMESPACE = QUOTA_ROUTER_NAMESPACE;
export { Config, resolveConfig };
export { BudgetTracker } from "./budget.js";
export { createFingerprint, createRouteFingerprint, stableStringify } from "./fingerprint.js";
export { effectiveCandidateOrder, effectiveCandidatePriority, isInPeakWindow, isScheduleBlocked } from "./schedule.js";
export { resolveModelPolicies, SubtaskRouter } from "./subtask.js";
export const inject = ['settings', 'llm', 'agents', 'tools'];
function textOf(message) {
    return (message.content ?? []).filter((block) => block.type === 'text').map((block) => block.text ?? '').join(' ').trim();
}
function selectionOf(candidate) {
    return {
        provider: candidate.provider,
        model: candidate.model,
        ...(candidate.reasoningEffort === undefined ? {} : { reasoningEffort: candidate.reasoningEffort }),
    };
}
function equal(a, b) {
    return a.provider === b.provider && a.model === b.model && (a.reasoningEffort ?? '') === (b.reasoningEffort ?? '');
}
function turnKey(turn) {
    return String(turn);
}
function applySelection(agent, target) {
    const selection = {
        provider: target.provider,
        model: target.model,
        ...(target.reasoningEffort === undefined ? {} : { reasoningEffort: ReasoningEffortId(target.reasoningEffort) }),
    };
    const current = agent.model?.current?.() ?? agent.session.requestHeader()?.config;
    if (current !== undefined && equal({ provider: current.provider, model: current.model, ...(current.reasoningEffort === undefined ? {} : { reasoningEffort: String(current.reasoningEffort) }) }, target))
        return;
    if (agent.model?.select !== undefined) {
        agent.model.select(selection);
        return;
    }
    agent.session.append('request/header', {
        header: { config: selection },
        reason: 'change',
    });
}
/**
 * Multi-source candidate-chain policy for DSH. It deliberately owns no
 * provider/credential/retry adapter; it only chooses among DSH-native routes.
 */
export function apply(ctx, rawConfig = {}) {
    const anySettings = ctx.settings;
    const settings = anySettings.register?.(QUOTA_ROUTER_SETTINGS_NAMESPACE, Config, {
        base: rawConfig,
        applies: 'live',
        validate: (value) => { resolveConfig(value); },
    });
    let disposeSettingsUi;
    if (anySettings.configure !== undefined) {
        try {
            disposeSettingsUi = anySettings.configure({ auto: false });
        }
        catch {
            // Another instance or test harness may have already configured presentation.
        }
    }
    installQuotaRouterWeb(ctx, (sessionId) => ledger.snapshotForSession(sessionId));
    const disposeBundledSkill = registerBundledSkill(ctx);
    const readSettings = () => {
        const scope = settings;
        if (scope?.get !== undefined)
            return scope.get();
        const descriptor = ctx.settings.describe().find((entry) => String(entry.ns) === QUOTA_ROUTER_NAMESPACE);
        return descriptor?.value ?? descriptor?.user ?? rawConfig;
    };
    let activeConfig = resolveConfig(readSettings());
    let configGeneration = 0;
    const runtime = new WeakMap();
    const cooldowns = new Map();
    const transientFailures = new Map();
    const validated = new Map();
    const stickyRoutes = new Map();
    const stickySessionHeaders = new Map();
    const usageRoutes = new Map();
    const usageSteps = new Set();
    let ledger = new Ledger(activeConfig.ledgerLimit);
    const createBudgetTracker = (config) => new BudgetTracker({
        limits: config.dailyTokenBudget,
        action: config.budgetAction,
        timezone: config.budgetTimezone,
        persistencePath: config.persistence?.path,
        onError: (error) => {
            ctx.logger.warn('[dsh-quota-router] budget persistence error: %s', error instanceof Error ? error.message : String(error));
        },
    });
    let budgetTracker = createBudgetTracker(activeConfig);
    void budgetTracker.hydrate();
    let validationEpoch = 0;
    let validationAbort = new AbortController();
    let validatedGeneration = -1;
    let validationReady = Promise.resolve();
    const selections = new WeakMap();
    const selectionDisposers = new Set();
    const STICKY_LIMIT = 256;
    const isStickyEnabled = (profile) => profile.sticky ?? activeConfig.sessionCacheAffinity;
    const setStickyRoute = (key, sourceId) => {
        stickyRoutes.delete(key);
        stickyRoutes.set(key, sourceId);
        while (stickyRoutes.size > STICKY_LIMIT) {
            const oldest = stickyRoutes.keys().next().value;
            if (oldest === undefined)
                break;
            stickyRoutes.delete(oldest);
        }
    };
    const setStickySessionHeader = (sessionId, binding) => {
        stickySessionHeaders.delete(sessionId);
        stickySessionHeaders.set(sessionId, binding);
        while (stickySessionHeaders.size > STICKY_LIMIT) {
            const oldest = stickySessionHeaders.keys().next().value;
            if (oldest === undefined)
                break;
            stickySessionHeaders.delete(oldest);
        }
    };
    const rememberUsage = (sessionId, turn, sourceId, tier) => {
        const routeMap = usageRoutes.get(sessionId) ?? new Map();
        routeMap.set(turn, { sourceId, tier });
        while (routeMap.size > 64) {
            const oldest = routeMap.keys().next().value;
            if (oldest === undefined)
                break;
            routeMap.delete(oldest);
        }
        usageRoutes.set(sessionId, routeMap);
    };
    const getRuntime = (agent) => {
        const existing = runtime.get(agent);
        if (existing !== undefined)
            return existing;
        const created = { turns: new Map() };
        runtime.set(agent, created);
        return created;
    };
    const candidateKey = (profileId, candidate) => JSON.stringify([profileId, candidate.sourceId]);
    const candidateIdentity = (profileId, candidate) => JSON.stringify([profileId, candidate.sourceId]);
    let policyVersion = createFingerprint(activeConfig);
    const clearAgentRoutes = () => {
        // WeakMap entries are intentionally not enumerable. The generation check
        // makes any in-flight decision inert after a live configuration change.
        validated.clear();
        validatedGeneration = -1;
    };
    const validateCandidates = async (generation, signal) => {
        const epoch = ++validationEpoch;
        validated.clear();
        const next = new Map();
        const jobs = [];
        const shared = new Map();
        for (const profile of activeConfig.profiles) {
            for (const candidate of profile.candidates) {
                if (!candidate.autoEligible)
                    continue;
                const selection = selectionOf(candidate);
                const selectionKey = JSON.stringify([selection.provider, selection.model, selection.reasoningEffort ?? '']);
                let validation = shared.get(selectionKey);
                if (validation === undefined) {
                    validation = resolveWithinTimeout(ctx.llm, selection, signal);
                    shared.set(selectionKey, validation);
                }
                jobs.push(validation.then((target) => {
                    next.set(candidateKey(profile.id, candidate), target);
                }).catch((error) => {
                    if (!signal.aborted)
                        ctx.logger.warn('[dsh-quota-router] profile=%s source=%s is unavailable: %s', profile.id, candidate.sourceId, error instanceof Error ? error.message : String(error));
                }));
            }
        }
        await Promise.all(jobs);
        if (epoch !== validationEpoch || generation !== configGeneration)
            return;
        for (const [key, target] of next)
            validated.set(key, target);
        validatedGeneration = generation;
    };
    const startValidation = () => {
        validationAbort.abort();
        validationAbort = new AbortController();
        const generation = configGeneration;
        validated.clear();
        validatedGeneration = -1;
        validationReady = validateCandidates(generation, validationAbort.signal).catch((error) => {
            ctx.logger.warn('[dsh-quota-router] native route validation failed: %s', error instanceof Error ? error.message : String(error));
        });
    };
    const waitForValidation = async (signal) => {
        let pending;
        do {
            pending = validationReady;
            await awaitAbortable(pending, signal);
        } while (pending !== validationReady);
    };
    const healthKey = (candidate) => JSON.stringify([candidate.sourceId, routeKey(selectionOf(candidate))]);
    const endExpiredCooldown = (route) => {
        const until = cooldowns.get(route);
        if (until === undefined || until > Date.now())
            return;
        cooldowns.delete(route);
        ledger.recordCooldown({ route, until, state: 'ended' });
    };
    const isCoolingDown = (candidate) => {
        const route = healthKey(candidate);
        endExpiredCooldown(route);
        const until = cooldowns.get(route) ?? 0;
        return until > Date.now();
    };
    const isBudgetBlocked = (candidate, now) => {
        const status = budgetTracker.check(candidate, now);
        if (!status.exceeded)
            return false;
        if (activeConfig.budgetAction === 'warn') {
            ctx.logger.warn('[dsh-quota-router] daily token budget exceeded for key=%s (%s/%s tokens), allowing due to budgetAction=warn', status.key ?? candidate.sourceId, status.used ?? 0, status.limit ?? 0);
            return false;
        }
        return true;
    };
    const ensureSubagentSelection = (agent) => {
        if (agent.session.header.origin !== 'subagent' || selections.has(agent))
            return;
        const disposeInstalled = installModelSelection(agent.ctx);
        const dispose = () => { disposeInstalled(); selectionDisposers.delete(dispose); };
        selections.set(agent, dispose);
        selectionDisposers.add(dispose);
    };
    const appendRouteReceipt = (agent, value, eventType, details = {}) => {
        const agentId = String(agent.id);
        const sessionId = String(agent.session.id);
        const turnId = value.decision.turn;
        const candidate = details.candidateIdentity ?? value.decision.candidateIdentity;
        const eventId = createFingerprint([
            sessionId,
            agentId,
            turnId,
            eventType,
            candidate,
            value.decision.routeDecisionFingerprint,
            details.failureCode,
            details.attempt,
        ]);
        return ledger.appendReceipt({
            eventId,
            eventType,
            policyVersion: value.decision.policyVersion ?? policyVersion,
            policyFingerprint: policyVersion,
            occurredAt: new Date().toISOString(),
            ...(details.attempt === undefined ? {} : { sequence: details.attempt }),
            type: eventType,
            at: Date.now(),
            agentId,
            sessionId,
            ...(turnId === undefined ? {} : { turnId }),
            profileId: value.decision.profileId,
            candidateIndex: value.decision.candidateIndex,
            ...(candidate === undefined ? {} : { candidateIdentity: candidate }),
            route: { ...value.decision.selection },
            sourceTier: value.decision.sourceTier,
            ...(value.decision.routeDecisionFingerprint === undefined ? {} : { routeDecisionFingerprint: value.decision.routeDecisionFingerprint }),
            ...(details.failureCode === undefined ? {} : { failureCode: details.failureCode }),
        });
    };
    const record = (agent, value, reason, failureCode) => {
        const route = value.decision.selection;
        const receiptType = reason === 'escalated' ? 'escalated' : reason === 'initial' ? 'selected' : 'fallback';
        const receipt = appendRouteReceipt(agent, value, receiptType, { ...(failureCode === undefined ? {} : { failureCode }) });
        if (receipt === 'conflict') {
            ctx.logger.warn('[dsh-quota-router] conflicting route receipt profile=%s turn=%s type=%s', value.decision.profileId, value.decision.turn ?? 'unknown', receiptType);
            return;
        }
        if (receipt === 'duplicate')
            return;
        ledger.append(String(agent.id), value.decision, value.profile.candidates.length, reason, failureCode);
        ctx.logger.info('[dsh-quota-router] profile=%s candidate=%s/%s route=%s/%s tier=%s reason=%s%s', value.decision.profileId, value.decision.candidateIndex + 1, value.profile.candidates.length, route.provider, route.model, value.decision.sourceTier, reason, failureCode === undefined ? '' : ` failure=${failureCode}`);
        if (activeConfig.notifyOnSwitch && reason !== 'initial') {
            ctx.logger.info(`[dsh-quota-router] ${reason} profile=${value.decision.profileId} route=${route.provider}/${route.model}${failureCode ? ` (${failureCode})` : ''}`);
            try {
                ;
                ctx.emit?.('quota-router/switch', {
                    reason,
                    profileId: value.decision.profileId,
                    provider: route.provider,
                    model: route.model,
                    sourceTier: value.decision.sourceTier,
                    ...(failureCode === undefined ? {} : { failureCode }),
                });
            }
            catch {
                // Never let switch notification listeners break routing.
            }
        }
    };
    const selectAndApply = (agent, profile, decision, reason, failureCode) => {
        if (decision.turn === undefined)
            return undefined;
        const candidate = profile.candidates[decision.candidateIndex];
        if (candidate === undefined)
            return undefined;
        const target = validated.get(candidateKey(profile.id, candidate));
        if (target === undefined || validatedGeneration !== configGeneration) {
            ctx.logger.warn('[dsh-quota-router] profile=%s source=%s has not passed native route validation', profile.id, candidate.sourceId);
            return undefined;
        }
        const agentState = getRuntime(agent);
        const existing = agentState.turns.get(turnKey(decision.turn));
        const preserveMeta = existing !== undefined && existing.generation === configGeneration;
        const state = {
            profile,
            decision: {
                ...decision,
                selection: target,
                policyVersion,
                candidateIdentity: candidateIdentity(profile.id, candidate),
                routeDecisionFingerprint: createRouteFingerprint({
                    policyVersion,
                    policyFingerprint: policyVersion,
                    profileId: profile.id,
                    candidateIndex: decision.candidateIndex,
                    candidateIdentity: candidateIdentity(profile.id, candidate),
                    selection: target,
                    sourceTier: candidate.sourceTier,
                    host: { validationGeneration: validatedGeneration, route: routeKey(target) },
                    health: {
                        coolingDown: false,
                        cooldownUntil: cooldowns.get(healthKey(candidate)) ?? 0,
                        transientFailures: transientFailures.get(healthKey(candidate)) ?? 0,
                    },
                }),
            },
            generation: configGeneration,
            ...(preserveMeta && existing.failures !== undefined ? { failures: existing.failures } : {}),
            ...(preserveMeta && existing.escalatedFrom !== undefined ? { escalatedFrom: existing.escalatedFrom } : {}),
        };
        agentState.turns.set(turnKey(decision.turn), state);
        while (agentState.turns.size > 64) {
            const oldest = agentState.turns.keys().next().value;
            if (oldest === undefined)
                break;
            agentState.turns.delete(oldest);
        }
        const sessionId = String(agent.session.id);
        if (isStickyEnabled(profile) && candidate.sessionPinHeader !== undefined) {
            setStickySessionHeader(sessionId, { provider: target.provider, model: target.model, headerName: candidate.sessionPinHeader });
        }
        else {
            stickySessionHeaders.delete(sessionId);
        }
        rememberUsage(sessionId, turnKey(decision.turn), candidate.sourceId, state.decision.sourceTier);
        ensureSubagentSelection(agent);
        applySelection(agent, target);
        record(agent, state, reason, failureCode);
        return state;
    };
    const onPreStep = async (payload, next) => {
        const result = await next();
        if (typeof result !== 'object' || result === null || result.kind !== 'enter' || !activeConfig.enabled)
            return result;
        if (getRuntime(payload.agent).turns.has(turnKey(payload.turn)))
            return result;
        const entered = result;
        let profile;
        for (const message of entered.messages) {
            if (message.source?.kind !== 'user')
                continue;
            profile = matchProfile(activeConfig.profiles, textOf(message), activeConfig.matchCase);
            if (profile !== undefined)
                break;
        }
        if (profile === undefined)
            return result;
        let decisionReason = 'initial';
        if (profile.escalateTo !== undefined && profile.escalateKeywords !== undefined && profile.escalateKeywords.length > 0) {
            const matchedEscalateKeyword = entered.messages.some((message) => {
                if (message.source?.kind !== 'user')
                    return false;
                const text = textOf(message);
                if (text.length === 0)
                    return false;
                const haystack = activeConfig.matchCase ? text : text.toLowerCase();
                return profile.escalateKeywords.some((keyword) => haystack.includes(activeConfig.matchCase ? keyword : keyword.toLowerCase()));
            });
            if (matchedEscalateKeyword) {
                const targetProfile = activeConfig.profiles.find((p) => p.id === profile.escalateTo && p.enabled);
                if (targetProfile !== undefined) {
                    profile = targetProfile;
                    decisionReason = 'escalated';
                }
            }
        }
        const generation = configGeneration;
        try {
            await waitForValidation(payload.signal);
        }
        catch {
            return result;
        }
        if (!activeConfig.enabled || generation !== configGeneration || validatedGeneration !== configGeneration)
            return result;
        const now = Date.now();
        const isBlocked = (candidate) => {
            const target = validated.get(candidateKey(profile.id, candidate));
            return target === undefined || isCoolingDown(candidate) || isScheduleBlocked(candidate, now) || isBudgetBlocked(candidate, now);
        };
        const sessionId = String(payload.agent.session.id);
        const stickyKey = `${sessionId}:${profile.id}`;
        let decision;
        if (decisionReason !== 'escalated' && isStickyEnabled(profile)) {
            const stickySourceId = stickyRoutes.get(stickyKey);
            if (stickySourceId !== undefined) {
                const stickyIndex = profile.candidates.findIndex((candidate) => candidate.sourceId === stickySourceId);
                const stickyCandidate = stickyIndex >= 0 ? profile.candidates[stickyIndex] : undefined;
                if (stickyCandidate !== undefined && stickyCandidate.autoEligible && !isBlocked(stickyCandidate)) {
                    decision = {
                        profileId: profile.id,
                        candidateIndex: stickyIndex,
                        selection: selectionOf(stickyCandidate),
                        sourceTier: stickyCandidate.sourceTier,
                        ...(payload.turn === undefined ? {} : { turn: payload.turn }),
                    };
                    setStickyRoute(stickyKey, stickySourceId);
                }
                else {
                    stickyRoutes.delete(stickyKey);
                }
            }
        }
        if (decision === undefined) {
            decision = initialDecision(profile, isBlocked, payload.turn, effectiveCandidateOrder(profile, now));
        }
        if (decision === undefined) {
            ctx.logger.warn('[dsh-quota-router] profile=%s has no healthy auto-eligible candidate', profile.id);
            return result;
        }
        const applied = selectAndApply(payload.agent, profile, decision, decisionReason);
        if (applied !== undefined && isStickyEnabled(profile)) {
            const chosen = profile.candidates[applied.decision.candidateIndex];
            if (chosen !== undefined)
                setStickyRoute(stickyKey, chosen.sourceId);
        }
        return result;
    };
    const onFailure = async (payload, next) => {
        let state = getRuntime(payload.agent).turns.get(turnKey(payload.turn));
        if (state === undefined)
            return next();
        if (state.generation !== configGeneration) {
            try {
                await waitForValidation(payload.signal);
            }
            catch {
                return next();
            }
            if (validatedGeneration !== configGeneration)
                return next();
            const profile = activeConfig.profiles.find((value) => value.id === state?.profile.id);
            const oldCandidate = state.profile.candidates[state.decision.candidateIndex];
            if (profile === undefined)
                return next();
            const candidateIndex = oldCandidate === undefined ? -1 : profile.candidates.findIndex((candidate) => candidate.sourceId === oldCandidate.sourceId);
            if (candidateIndex < 0) {
                const now = Date.now();
                const replacement = initialDecision(profile, (candidate) => validated.get(candidateKey(profile.id, candidate)) === undefined || isCoolingDown(candidate) || isScheduleBlocked(candidate, now) || isBudgetBlocked(candidate, now), payload.turn, effectiveCandidateOrder(profile, now));
                if (replacement === undefined || selectAndApply(payload.agent, profile, replacement, 'initial', payload.failure.code) === undefined)
                    return next();
                return { kind: 'retry' };
            }
            const candidate = profile.candidates[candidateIndex];
            if (candidate === undefined)
                return next();
            const rebound = selectAndApply(payload.agent, profile, {
                profileId: profile.id,
                candidateIndex,
                selection: selectionOf(candidate),
                sourceTier: candidate.sourceTier,
                turn: payload.turn,
            }, 'initial', payload.failure.code);
            if (rebound === undefined)
                return next();
            state = rebound;
        }
        if (payload.provider !== undefined && payload.provider !== state.decision.selection.provider)
            return next();
        const kind = classifyFailure(payload.failure);
        if (kind === 'other') {
            appendRouteReceipt(payload.agent, state, isRefusalFailure(payload.failure) ? 'refused' : 'failed', { ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
            return next();
        }
        state.failures = (state.failures ?? 0) + 1;
        let retriedBelowThreshold = false;
        if (kind === 'stable' && activeConfig.stableCooldownMs > 0) {
            const currentCandidate = state.profile.candidates[state.decision.candidateIndex];
            if (currentCandidate !== undefined) {
                const route = healthKey(currentCandidate);
                endExpiredCooldown(route);
                if (!cooldowns.has(route)) {
                    const cooldownDuration = resolveCooldownMs(payload.failure, activeConfig.stableCooldownMs);
                    const until = Date.now() + cooldownDuration;
                    cooldowns.set(route, until);
                    ledger.recordCooldown({ route, until, state: 'opened', agentId: String(payload.agent.id), profileId: state.profile.id, candidateIndex: state.decision.candidateIndex, ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
                    appendRouteReceipt(payload.agent, state, 'cooldown', { ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
                }
            }
        }
        if (kind === 'transient') {
            const currentCandidate = state.profile.candidates[state.decision.candidateIndex];
            if (currentCandidate === undefined)
                return next();
            const route = healthKey(currentCandidate);
            endExpiredCooldown(route);
            if (!cooldowns.has(route)) {
                const failures = (transientFailures.get(route) ?? 0) + 1;
                if (failures < activeConfig.transientFailureThreshold) {
                    transientFailures.set(route, failures);
                    retriedBelowThreshold = true;
                    const canEscalateNow = state.profile.escalateTo !== undefined
                        && !(state.escalatedFrom?.has(state.profile.id) ?? false)
                        && state.failures >= (state.profile.escalateAfterFailures ?? 2);
                    if (!canEscalateNow) {
                        appendRouteReceipt(payload.agent, state, 'retried', { attempt: failures, ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
                        return next();
                    }
                }
                else {
                    transientFailures.delete(route);
                    const cooldownDuration = resolveCooldownMs(payload.failure, activeConfig.cooldownMs);
                    const until = Date.now() + cooldownDuration;
                    cooldowns.set(route, until);
                    ledger.recordCooldown({ route, until, state: 'opened', agentId: String(payload.agent.id), profileId: state.profile.id, candidateIndex: state.decision.candidateIndex, ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
                    appendRouteReceipt(payload.agent, state, 'cooldown', { ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
                    ctx.logger.warn('[dsh-quota-router] cooldown route=%s until=%s failures=%s', route, new Date(until).toISOString(), failures);
                }
            }
        }
        const now = Date.now();
        const isBlockedFor = (targetProfile) => (candidate) => {
            const target = validated.get(candidateKey(targetProfile.id, candidate));
            return target === undefined || isCoolingDown(candidate) || isScheduleBlocked(candidate, now) || isBudgetBlocked(candidate, now);
        };
        const following = nextDecision(state.profile, state.decision, isBlockedFor(state.profile), payload.turn, effectiveCandidateOrder(state.profile, now));
        const escalatedFrom = state.escalatedFrom ?? new Set();
        const escalateThreshold = state.profile.escalateAfterFailures ?? 2;
        if (state.profile.escalateTo !== undefined
            && !escalatedFrom.has(state.profile.id)
            && (state.failures >= escalateThreshold || following === undefined)) {
            const targetProfile = activeConfig.profiles.find((p) => p.id === state.profile.escalateTo && p.enabled);
            if (targetProfile !== undefined) {
                const escalatedDecision = initialDecision(targetProfile, isBlockedFor(targetProfile), payload.turn, effectiveCandidateOrder(targetProfile, now));
                if (escalatedDecision !== undefined) {
                    escalatedFrom.add(state.profile.id);
                    state.escalatedFrom = escalatedFrom;
                    const changed = selectAndApply(payload.agent, targetProfile, escalatedDecision, 'escalated', payload.failure.code);
                    if (changed !== undefined) {
                        if (isStickyEnabled(targetProfile)) {
                            const chosen = targetProfile.candidates[changed.decision.candidateIndex];
                            if (chosen !== undefined)
                                setStickyRoute(`${String(payload.agent.session.id)}:${targetProfile.id}`, chosen.sourceId);
                        }
                        if (payload.agent.model !== undefined && !equal(changed.decision.selection, state.decision.selection))
                            return next();
                        return { kind: 'retry' };
                    }
                }
            }
        }
        if (retriedBelowThreshold) {
            const currentCandidate = state.profile.candidates[state.decision.candidateIndex];
            const route = currentCandidate === undefined ? '' : healthKey(currentCandidate);
            const attempt = transientFailures.get(route) ?? 1;
            appendRouteReceipt(payload.agent, state, 'retried', { attempt, ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
            return next();
        }
        if (following === undefined) {
            if (isStickyEnabled(state.profile)) {
                stickyRoutes.delete(`${String(payload.agent.session.id)}:${state.profile.id}`);
            }
            appendRouteReceipt(payload.agent, state, 'failed', { ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
            ctx.logger.warn('[dsh-quota-router] profile=%s exhausted candidates after %s', state.profile.id, payload.failure.code ?? 'unknown');
            return next();
        }
        const reason = kind === 'transient' ? 'cooldown' : 'fallback';
        const changed = selectAndApply(payload.agent, state.profile, following, reason, payload.failure.code);
        if (changed === undefined)
            return next();
        if (isStickyEnabled(state.profile)) {
            const chosen = state.profile.candidates[changed.decision.candidateIndex];
            if (chosen !== undefined)
                setStickyRoute(`${String(payload.agent.session.id)}:${state.profile.id}`, chosen.sourceId);
        }
        if (payload.agent.model !== undefined && !equal(changed.decision.selection, state.decision.selection))
            return next();
        return { kind: 'retry' };
    };
    const onRequest = async (payload, next) => {
        const base = await next();
        let state = getRuntime(payload.agent).turns.get(turnKey(payload.turn));
        if (base === undefined || state === undefined)
            return base;
        if (state.generation !== configGeneration || validatedGeneration !== configGeneration) {
            try {
                await waitForValidation(payload.signal);
            }
            catch {
                return base;
            }
            if (validatedGeneration !== configGeneration)
                return base;
            if (state.generation !== configGeneration) {
                const profile = activeConfig.profiles.find((value) => value.id === state?.profile.id);
                const oldCandidate = state.profile.candidates[state.decision.candidateIndex];
                const candidateIndex = oldCandidate === undefined || profile === undefined ? -1 : profile.candidates.findIndex((candidate) => candidate.sourceId === oldCandidate.sourceId);
                const candidate = candidateIndex < 0 || profile === undefined ? undefined : profile.candidates[candidateIndex];
                if (profile === undefined || candidate === undefined)
                    return base;
                state = selectAndApply(payload.agent, profile, {
                    profileId: profile.id,
                    candidateIndex,
                    selection: selectionOf(candidate),
                    sourceTier: candidate.sourceTier,
                    turn: payload.turn,
                }, 'initial');
                if (state === undefined)
                    return base;
            }
        }
        const candidate = state.profile.candidates[state.decision.candidateIndex];
        if (candidate === undefined || validated.get(candidateKey(state.profile.id, candidate)) === undefined)
            return base;
        const target = state.decision.selection;
        if (payload.agent.model !== undefined && !equal({ provider: base.provider, model: base.model, ...(base.reasoningEffort === undefined ? {} : { reasoningEffort: String(base.reasoningEffort) }) }, target)) {
            return base;
        }
        return {
            ...base,
            provider: target.provider,
            model: target.model,
            ...(target.reasoningEffort === undefined ? {} : { reasoningEffort: ReasoningEffortId(target.reasoningEffort) }),
        };
    };
    const onSessionEvent = (session, event) => {
        const sessionId = String(session.id);
        const data = event.data;
        if (event.type === 'assistant/chunk' && data?.chunk?.type === 'usage' && data.chunk.usage !== undefined && data.turn !== undefined && data.step !== undefined) {
            const routeInfo = usageRoutes.get(sessionId)?.get(turnKey(data.turn));
            if (routeInfo === undefined)
                return;
            const eventId = `${sessionId}:${data.turn}:${data.step}`;
            if (usageSteps.has(eventId))
                return;
            usageSteps.add(eventId);
            while (usageSteps.size > 128)
                usageSteps.delete(usageSteps.values().next().value);
            ledger.recordUsage(routeInfo.tier, data.chunk.usage, eventId, sessionId);
            const totalTokens = (data.chunk.usage.inputTokens ?? 0) + (data.chunk.usage.outputTokens ?? 0);
            if (totalTokens > 0)
                budgetTracker.record(routeInfo.sourceId, routeInfo.tier, totalTokens);
            return;
        }
        if (event.type !== 'assistant/message')
            return;
        const usage = data?.usage;
        if (usage === undefined || data?.turn === undefined)
            return;
        const routeMap = usageRoutes.get(sessionId);
        const routeInfo = routeMap?.get(turnKey(data.turn));
        if (routeInfo === undefined)
            return;
        const stepKey = `${sessionId}:${data.turn}:${data.step ?? 'message'}`;
        if (usageSteps.has(stepKey))
            return;
        usageSteps.add(stepKey);
        while (usageSteps.size > 128)
            usageSteps.delete(usageSteps.values().next().value);
        const eventId = event.seq === undefined
            ? data.message?.id === undefined ? undefined : `${sessionId}:message:${data.message.id}`
            : `${sessionId}:event:${event.seq}`;
        ledger.recordUsage(routeInfo.tier, usage, eventId, sessionId);
        const totalTokens = (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
        if (totalTokens > 0)
            budgetTracker.record(routeInfo.sourceId, routeInfo.tier, totalTokens);
    };
    const onTurnStopping = (payload) => {
        const agentState = runtime.get(payload.agent);
        const state = agentState?.turns.get(turnKey(payload.turn));
        if (state !== undefined)
            appendRouteReceipt(payload.agent, state, 'completed');
        agentState?.turns.delete(turnKey(payload.turn));
        const sessionId = String(payload.agent.session.id);
        const routeMap = usageRoutes.get(sessionId);
        if (routeMap === undefined)
            return;
        routeMap.delete(turnKey(payload.turn));
        if (routeMap.size === 0)
            usageRoutes.delete(sessionId);
    };
    const onPiAiRequestHeaders = (request, next) => {
        const out = next();
        if (!activeConfig.enabled || request.purpose !== undefined || request.sessionId === undefined) {
            return out;
        }
        const rawId = String(request.sessionId).trim();
        if (rawId.length === 0)
            return out;
        const binding = stickySessionHeaders.get(rawId);
        if (binding !== undefined
            && binding.provider === request.provider
            && binding.model === request.model
            && !out.has(binding.headerName)) {
            const headerValue = /^[A-Za-z0-9._:-]{1,128}$/.test(rawId)
                ? rawId
                : createFingerprint(rawId).slice(0, 64);
            out.set(binding.headerName, headerValue);
        }
        return out;
    };
    const anyCtx = ctx;
    const disposePreStep = anyCtx.on('agent/pre-step', onPreStep);
    const disposeFailure = anyCtx.on('agent/request-error', onFailure);
    const disposeRequest = anyCtx.on('agent/request', onRequest);
    const disposeSessionEvent = anyCtx.on('session/event', onSessionEvent);
    const disposeTurnStopping = anyCtx.on('agent/turn-stopping', onTurnStopping);
    const disposePiAiRequestHeaders = anyCtx.on('llm-pi-ai/request-headers', onPiAiRequestHeaders);
    const disposeStatus = anyCtx.tools.register({
        name: 'quota_router_status',
        description: 'Show quota-router decisions, source-tier usage and active route cooldowns.',
        parameters: { type: 'object', properties: {} },
        output: {
            schema: { type: 'object' },
            render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async () => {
            const now = Date.now();
            return {
                ledger: ledger.snapshot(),
                cooldowns: [...cooldowns.entries()]
                    .filter(([route, until]) => { endExpiredCooldown(route); return cooldowns.get(route) === until; })
                    .map(([route, until]) => ({ route, until })),
                activePeakSources: activeConfig.sources
                    .filter((source) => source.schedule !== undefined)
                    .map((source) => ({
                    sourceId: source.id,
                    provider: source.provider,
                    action: source.schedule?.action ?? 'deprioritize',
                    inPeak: isInPeakWindow(source.schedule, now),
                })),
                stickyRoutes: stickyRoutes.size,
                budget: budgetTracker.snapshot(now),
            };
        },
    });
    startValidation();
    const reloadLiveSettings = (next) => {
        try {
            activeConfig = resolveConfig(next);
            policyVersion = createFingerprint(activeConfig);
            configGeneration += 1;
            clearAgentRoutes();
            stickyRoutes.clear();
            stickySessionHeaders.clear();
            cooldowns.clear();
            transientFailures.clear();
            ledger.resize(activeConfig.ledgerLimit);
            const previousBudgetTracker = budgetTracker;
            const nextBudgetTracker = createBudgetTracker(activeConfig);
            budgetTracker = nextBudgetTracker;
            void previousBudgetTracker.flush().then(() => nextBudgetTracker.hydrate());
            startValidation();
        }
        catch (error) {
            ctx.logger.warn('[dsh-quota-router] ignoring invalid live settings: %s', error instanceof Error ? error.message : String(error));
        }
    };
    const disposeWatch = settings?.watch?.(reloadLiveSettings);
    const disposeSettingsUpdated = anyCtx.on('settings/document-updated', (ns) => {
        if (String(ns) === QUOTA_ROUTER_NAMESPACE)
            reloadLiveSettings(readSettings());
    });
    const disposeAdaptersUpdated = anyCtx.on('llm/adapters-updated', () => { startValidation(); });
    return () => {
        disposePreStep();
        disposeFailure();
        disposeRequest();
        disposeSessionEvent();
        disposeTurnStopping();
        disposePiAiRequestHeaders();
        disposeStatus();
        disposeWatch?.();
        disposeSettingsUpdated();
        disposeAdaptersUpdated();
        disposeSettingsUi?.();
        disposeBundledSkill();
        validationAbort.abort();
        stickyRoutes.clear();
        stickySessionHeaders.clear();
        usageRoutes.clear();
        void budgetTracker.flush();
        for (const dispose of [...selectionDisposers])
            dispose();
    };
}
//# sourceMappingURL=index.js.map