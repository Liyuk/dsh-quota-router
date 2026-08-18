import { settingsNamespace } from '@deepseek-ai/dsh-settings';
import { installModelSelection } from '@deepseek-ai/dsh-agent';
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { canonicalHeader } from '@deepseek-ai/dsh-session';
import { resolveTarget } from "./catalog.js";
import { Config, resolveConfig } from "./config.js";
import { Ledger } from "./ledger.js";
import { classifyFailure, initialDecision, matchProfile, nextDecision, routeKey } from "./router.js";
export const name = '@liyuk/dsh-quota-router';
export const QUOTA_ROUTER_SETTINGS_NAMESPACE = settingsNamespace('quota-router');
export { Config };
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
    const runtime = new WeakMap();
    const cooldowns = new Map();
    const validated = new Map();
    /** sessionId → the source tier of the agent's active route (usage attribution). */
    const usageTiers = new Map();
    let validationEpoch = 0;
    const selections = new WeakMap();
    const selectionDisposers = new Set();
    let ledger = new Ledger(200);
    const config = () => resolveConfig((ctx.settings.describe().find((entry) => entry.ns === QUOTA_ROUTER_SETTINGS_NAMESPACE)?.user ?? rawConfig));
    const candidateId = (profileId, candidateIndex) => `${profileId}:${candidateIndex}`;
    const validateCandidates = async () => {
        const epoch = ++validationEpoch;
        const next = new Map();
        const cfg = config();
        for (const profile of cfg.profiles) {
            for (const [candidateIndex, candidate] of profile.candidates.entries()) {
                try {
                    next.set(candidateId(profile.id, candidateIndex), await resolveTarget(ctx.llm, selectionOf(candidate)));
                }
                catch (error) {
                    ctx.logger.warn('[dsh-quota-router] profile=%s candidate=%s is unavailable: %s', profile.id, candidateIndex + 1, error instanceof Error ? error.message : String(error));
                }
            }
        }
        if (epoch !== validationEpoch)
            return;
        validated.clear();
        for (const [key, target] of next)
            validated.set(key, target);
    };
    const isCoolingDown = (candidate) => {
        const until = cooldowns.get(routeKey(selectionOf(candidate))) ?? 0;
        if (until <= Date.now()) {
            cooldowns.delete(routeKey(selectionOf(candidate)));
            return false;
        }
        return true;
    };
    const isSelectable = (candidate) => {
        if (isCoolingDown(candidate))
            return false;
        return [...validated.values()].some((target) => equal(target, selectionOf(candidate)));
    };
    const isBlocked = (candidate) => !isSelectable(candidate);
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
    const record = (agent, value, reason, failureCode) => {
        ledger.append(String(agent.id), value.decision, value.profile.candidates.length, reason, failureCode);
        const route = value.decision.selection;
        ctx.logger.info('[dsh-quota-router] profile=%s candidate=%s/%s route=%s/%s tier=%s reason=%s%s', value.decision.profileId, value.decision.candidateIndex + 1, value.profile.candidates.length, route.provider, route.model, value.decision.sourceTier, reason, failureCode === undefined ? '' : ` failure=${failureCode}`);
    };
    const selectAndApply = (agent, profile, decision, reason, failureCode) => {
        const target = validated.get(candidateId(profile.id, decision.candidateIndex));
        if (target === undefined) {
            ctx.logger.warn('[dsh-quota-router] profile=%s candidate=%s has not passed native route validation', profile.id, decision.candidateIndex + 1);
            return false;
        }
        const state = { profile, decision: { ...decision, selection: target }, transientFailures: 0 };
        runtime.set(agent, state);
        usageTiers.set(String(agent.session.id), state.decision.sourceTier);
        ensureSubagentSelection(agent);
        applySelection(agent, target);
        record(agent, state, reason, failureCode);
        return true;
    };
    const routeIncoming = (payload) => {
        if (payload.message.source.kind !== 'user')
            return;
        const cfg = config();
        if (!cfg.enabled)
            return;
        const profile = matchProfile(cfg.profiles, textOf(payload.message), cfg.matchCase);
        if (profile === undefined)
            return;
        const decision = initialDecision(profile, isBlocked);
        if (decision === undefined) {
            ctx.logger.warn('[dsh-quota-router] profile=%s has no healthy auto-eligible candidate', profile.id);
            return;
        }
        if (!selectAndApply(payload.agent, profile, decision, 'initial'))
            return;
    };
    const onFailure = async (payload, next) => {
        const state = runtime.get(payload.agent);
        if (state === undefined)
            return next();
        const kind = classifyFailure(payload.failure);
        if (kind === 'other')
            return next();
        if (kind === 'transient') {
            state.transientFailures += 1;
            const cfg = config();
            if (state.transientFailures < cfg.transientFailureThreshold)
                return next();
            const until = Date.now() + cfg.cooldownMs;
            cooldowns.set(routeKey(state.decision.selection), until);
            ctx.logger.warn('[dsh-quota-router] cooldown route=%s until=%s failures=%s', routeKey(state.decision.selection), new Date(until).toISOString(), state.transientFailures);
        }
        const following = nextDecision(state.profile, state.decision, isBlocked, payload.turn);
        if (following === undefined) {
            ctx.logger.warn('[dsh-quota-router] profile=%s exhausted candidates after %s', state.profile.id, payload.failure.code ?? 'unknown');
            return next();
        }
        const reason = kind === 'transient' ? 'cooldown' : 'fallback';
        const changed = selectAndApply(payload.agent, state.profile, following, reason, payload.failure.code);
        if (!changed)
            return next();
        // DSH re-enters agent/request for this turn; that listener below applies the runtime decision.
        return { kind: 'retry' };
    };
    const onRequest = async (payload, next) => {
        const base = await next();
        const state = runtime.get(payload.agent);
        if (base === undefined || state === undefined)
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
        if (event.type !== 'assistant/message')
            return;
        const usage = event.data?.usage;
        if (usage === undefined)
            return;
        const tier = usageTiers.get(String(session.id));
        if (tier === undefined)
            return;
        ledger.recordUsage(tier, usage);
    };
    const anyCtx = ctx;
    const disposeIncoming = anyCtx.on('agent/inbox/inserted', routeIncoming);
    const disposeFailure = anyCtx.on('agent/request-error', onFailure);
    const disposeRequest = anyCtx.on('agent/request', onRequest);
    const disposeSessionEvent = anyCtx.on('session/event', onSessionEvent);
    const disposeStatus = anyCtx.tools.register({
        name: 'quota_router_status',
        description: 'Show quota-router decisions, source-tier usage and active route cooldowns.',
        parameters: { type: 'object', properties: {} },
        execute: async () => ({
            ledger: ledger.snapshot(),
            cooldowns: [...cooldowns.entries()]
                .filter(([, until]) => until > Date.now())
                .map(([route, until]) => ({ route, until })),
        }),
    });
    void validateCandidates();
    const disposeWatch = settings.watch(() => {
        const cfg = config();
        ledger = new Ledger(cfg.ledgerLimit);
        void validateCandidates();
    });
    const disposeAdaptersUpdated = anyCtx.on('llm/adapters-updated', () => { void validateCandidates(); });
    return () => {
        disposeIncoming();
        disposeFailure();
        disposeRequest();
        disposeSessionEvent();
        disposeStatus();
        disposeWatch();
        disposeAdaptersUpdated();
        for (const dispose of [...selectionDisposers])
            dispose();
    };
}
//# sourceMappingURL=index.js.map