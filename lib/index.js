import { settingsNamespace } from '@deepseek-ai/dsh-settings';
import { installModelSelection } from '@deepseek-ai/dsh-agent';
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { canonicalHeader } from '@deepseek-ai/dsh-session';
import { resolveTarget } from "./catalog.js";
import { Config, resolveConfig } from "./config.js";
import { Ledger } from "./ledger.js";
import { createFingerprint, createRouteFingerprint } from "./fingerprint.js";
import { classifyFailure, initialDecision, matchProfile, nextDecision, routeKey } from "./router.js";
import { QUOTA_ROUTER_NAMESPACE } from "./shared.js";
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
export const QUOTA_ROUTER_SETTINGS_NAMESPACE = settingsNamespace(QUOTA_ROUTER_NAMESPACE);
export { Config, resolveConfig };
export { createFingerprint, createRouteFingerprint, stableStringify } from "./fingerprint.js";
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
    const current = agent.session.requestHeader()?.config;
    if (current !== undefined && equal({ provider: current.provider, model: current.model, ...(current.reasoningEffort === undefined ? {} : { reasoningEffort: String(current.reasoningEffort) }) }, target))
        return;
    agent.session.append('request/header', {
        header: canonicalHeader({
            config: {
                provider: target.provider,
                model: target.model,
                ...(target.reasoningEffort === undefined ? {} : { reasoningEffort: ReasoningEffortId(target.reasoningEffort) }),
            },
        }),
        reason: 'change',
    });
}
/**
 * Multi-source candidate-chain policy for DSH. It deliberately owns no
 * provider/credential/retry adapter; it only chooses among DSH-native routes.
 */
export function apply(ctx, rawConfig = {}) {
    const settings = ctx.settings.register(QUOTA_ROUTER_SETTINGS_NAMESPACE, Config, {
        base: rawConfig,
        applies: 'live',
        validate: (value) => { resolveConfig(value); },
    });
    installQuotaRouterWeb(ctx, (sessionId) => ledger.snapshotForSession(sessionId));
    const readSettings = () => {
        const scope = settings;
        if (scope.get !== undefined)
            return scope.get();
        const descriptor = ctx.settings.describe().find((entry) => entry.ns === QUOTA_ROUTER_SETTINGS_NAMESPACE);
        return descriptor?.value ?? descriptor?.user ?? rawConfig;
    };
    let activeConfig = resolveConfig(readSettings());
    let configGeneration = 0;
    const runtime = new WeakMap();
    const cooldowns = new Map();
    const transientFailures = new Map();
    const validated = new Map();
    const usageRoutes = new Map();
    const usageSteps = new Set();
    let ledger = new Ledger(activeConfig.ledgerLimit);
    let validationEpoch = 0;
    let validationAbort = new AbortController();
    let validatedGeneration = -1;
    let validationReady = Promise.resolve();
    const selections = new WeakMap();
    const selectionDisposers = new Set();
    const rememberUsage = (sessionId, turn, tier) => {
        const routeMap = usageRoutes.get(sessionId) ?? new Map();
        routeMap.set(turn, tier);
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
    const ensureSubagentSelection = (agent) => {
        if (agent.session.header.origin !== 'subagent' || selections.has(agent))
            return;
        const selection = {
            get current() {
                const logged = agent.session.requestHeader()?.config;
                if (logged === undefined)
                    return undefined;
                return { provider: logged.provider, model: logged.model, ...(logged.reasoningEffort === undefined ? {} : { reasoningEffort: ReasoningEffortId(String(logged.reasoningEffort)) }) };
            },
            assembled: undefined,
        };
        const disposeInstalled = installModelSelection(agent.ctx, selection);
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
        const receiptType = reason === 'initial' ? 'selected' : 'fallback';
        const receipt = appendRouteReceipt(agent, value, receiptType, { ...(failureCode === undefined ? {} : { failureCode }) });
        if (receipt === 'conflict') {
            ctx.logger.warn('[dsh-quota-router] conflicting route receipt profile=%s turn=%s type=%s', value.decision.profileId, value.decision.turn ?? 'unknown', receiptType);
            return;
        }
        if (receipt === 'duplicate')
            return;
        ledger.append(String(agent.id), value.decision, value.profile.candidates.length, reason, failureCode);
        ctx.logger.info('[dsh-quota-router] profile=%s candidate=%s/%s route=%s/%s tier=%s reason=%s%s', value.decision.profileId, value.decision.candidateIndex + 1, value.profile.candidates.length, route.provider, route.model, value.decision.sourceTier, reason, failureCode === undefined ? '' : ` failure=${failureCode}`);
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
        };
        const agentState = getRuntime(agent);
        agentState.turns.set(turnKey(decision.turn), state);
        while (agentState.turns.size > 64) {
            const oldest = agentState.turns.keys().next().value;
            if (oldest === undefined)
                break;
            agentState.turns.delete(oldest);
        }
        rememberUsage(String(agent.session.id), turnKey(decision.turn), state.decision.sourceTier);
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
        const generation = configGeneration;
        try {
            await waitForValidation(payload.signal);
        }
        catch {
            return result;
        }
        if (!activeConfig.enabled || generation !== configGeneration || validatedGeneration !== configGeneration)
            return result;
        const decision = initialDecision(profile, (candidate) => {
            const target = validated.get(candidateKey(profile.id, candidate));
            return target === undefined || isCoolingDown(candidate);
        }, payload.turn);
        if (decision === undefined) {
            ctx.logger.warn('[dsh-quota-router] profile=%s has no healthy auto-eligible candidate', profile.id);
            return result;
        }
        selectAndApply(payload.agent, profile, decision, 'initial');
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
                const replacement = initialDecision(profile, (candidate) => validated.get(candidateKey(profile.id, candidate)) === undefined || isCoolingDown(candidate), payload.turn);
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
            appendRouteReceipt(payload.agent, state, 'failed', { ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
            return next();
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
                    appendRouteReceipt(payload.agent, state, 'retried', { attempt: failures, ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
                    return next();
                }
                transientFailures.delete(route);
                const until = Date.now() + activeConfig.cooldownMs;
                cooldowns.set(route, until);
                ledger.recordCooldown({ route, until, state: 'opened', agentId: String(payload.agent.id), profileId: state.profile.id, candidateIndex: state.decision.candidateIndex, ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
                appendRouteReceipt(payload.agent, state, 'cooldown', { ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
                ctx.logger.warn('[dsh-quota-router] cooldown route=%s until=%s failures=%s', route, new Date(until).toISOString(), failures);
            }
        }
        const following = nextDecision(state.profile, state.decision, (candidate) => {
            const target = validated.get(candidateKey(state.profile.id, candidate));
            return target === undefined || isCoolingDown(candidate);
        }, payload.turn);
        if (following === undefined) {
            appendRouteReceipt(payload.agent, state, 'failed', { ...(payload.failure.code === undefined ? {} : { failureCode: payload.failure.code }) });
            ctx.logger.warn('[dsh-quota-router] profile=%s exhausted candidates after %s', state.profile.id, payload.failure.code ?? 'unknown');
            return next();
        }
        const reason = kind === 'transient' ? 'cooldown' : 'fallback';
        const changed = selectAndApply(payload.agent, state.profile, following, reason, payload.failure.code);
        if (changed === undefined)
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
            const tier = usageRoutes.get(sessionId)?.get(turnKey(data.turn));
            if (tier === undefined)
                return;
            const eventId = `${sessionId}:${data.turn}:${data.step}`;
            if (usageSteps.has(eventId))
                return;
            usageSteps.add(eventId);
            while (usageSteps.size > 128)
                usageSteps.delete(usageSteps.values().next().value);
            ledger.recordUsage(tier, data.chunk.usage, eventId, sessionId);
            return;
        }
        if (event.type !== 'assistant/message')
            return;
        const usage = data?.usage;
        if (usage === undefined || data?.turn === undefined)
            return;
        const routeMap = usageRoutes.get(sessionId);
        const tier = routeMap?.get(turnKey(data.turn));
        if (tier === undefined)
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
        ledger.recordUsage(tier, usage, eventId, sessionId);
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
    const anyCtx = ctx;
    const disposePreStep = anyCtx.on('agent/pre-step', onPreStep);
    const disposeFailure = anyCtx.on('agent/request-error', onFailure);
    const disposeRequest = anyCtx.on('agent/request', onRequest);
    const disposeSessionEvent = anyCtx.on('session/event', onSessionEvent);
    const disposeTurnStopping = anyCtx.on('agent/turn-stopping', onTurnStopping);
    const disposeStatus = anyCtx.tools.register({
        name: 'quota_router_status',
        description: 'Show quota-router decisions, source-tier usage and active route cooldowns.',
        parameters: { type: 'object', properties: {} },
        output: {
            schema: { type: 'object' },
            render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async () => ({
            ledger: ledger.snapshot(),
            cooldowns: [...cooldowns.entries()]
                .filter(([route, until]) => { endExpiredCooldown(route); return cooldowns.get(route) === until; })
                .map(([route, until]) => ({ route, until })),
        }),
    });
    startValidation();
    const disposeWatch = settings.watch((next) => {
        try {
            activeConfig = resolveConfig(next);
            policyVersion = createFingerprint(activeConfig);
            configGeneration += 1;
            clearAgentRoutes();
            cooldowns.clear();
            transientFailures.clear();
            ledger.resize(activeConfig.ledgerLimit);
            startValidation();
        }
        catch (error) {
            ctx.logger.warn('[dsh-quota-router] ignoring invalid live settings: %s', error instanceof Error ? error.message : String(error));
        }
    });
    const disposeAdaptersUpdated = anyCtx.on('llm/adapters-updated', () => { startValidation(); });
    return () => {
        disposePreStep();
        disposeFailure();
        disposeRequest();
        disposeSessionEvent();
        disposeTurnStopping();
        disposeStatus();
        disposeWatch();
        disposeAdaptersUpdated();
        validationAbort.abort();
        usageRoutes.clear();
        for (const dispose of [...selectionDisposers])
            dispose();
    };
}
//# sourceMappingURL=index.js.map