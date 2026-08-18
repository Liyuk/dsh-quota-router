import type { Context } from '@deepseek-ai/cordis'
import { settingsNamespace } from '@deepseek-ai/dsh-settings'
import { installModelSelection, type Agent, type ModelSelectionRef } from '@deepseek-ai/dsh-agent'
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { canonicalHeader } from '@deepseek-ai/dsh-session'
import { resolveTarget, type NativeLlm } from './catalog.ts'
import { Config, resolveConfig } from './config.ts'
import { Ledger } from './ledger.ts'
import { classifyFailure, initialDecision, matchProfile, nextDecision, routeKey } from './router.ts'
import type { DecisionReason, ResolvedCandidate, ResolvedProfile, RouteDecision, RouteTarget, SourceTier } from './types.ts'

export const name = '@liyuk/dsh-quota-router'
export const QUOTA_ROUTER_SETTINGS_NAMESPACE = settingsNamespace('quota-router')
export { Config }
export const inject = ['settings', 'llm', 'agents', 'tools']

interface RuntimeDecision {
  decision: RouteDecision
  profile: ResolvedProfile
  transientFailures: number
}

interface RuntimeAgent extends Agent {
  ctx: Context
}

function textOf(message: { content?: Array<{ type?: string; text?: string }> }): string {
  return (message.content ?? []).filter((block) => block.type === 'text').map((block) => block.text ?? '').join(' ').trim()
}

function selectionOf(candidate: ResolvedCandidate): RouteTarget {
  return {
    provider: candidate.provider,
    model: candidate.model,
    ...(candidate.reasoningEffort === undefined ? {} : { reasoningEffort: candidate.reasoningEffort }),
  }
}

function equal(a: RouteTarget, b: RouteTarget): boolean {
  return a.provider === b.provider && a.model === b.model && (a.reasoningEffort ?? '') === (b.reasoningEffort ?? '')
}

function applySelection(agent: RuntimeAgent, target: RouteTarget): void {
  const current = agent.session.requestHeader()?.config
  if (current !== undefined && equal({ provider: current.provider, model: current.model, ...(current.reasoningEffort === undefined ? {} : { reasoningEffort: String(current.reasoningEffort) }) }, target)) return
  agent.session.append('request/header', {
    header: canonicalHeader({
      config: {
        provider: target.provider,
        model: target.model,
        ...(target.reasoningEffort === undefined ? {} : { reasoningEffort: ReasoningEffortId(target.reasoningEffort) }),
      },
    }),
    reason: 'change',
  })
}

/**
 * Multi-source candidate-chain policy for DSH. It deliberately owns no
 * provider/credential/retry adapter; it only chooses among DSH-native routes.
 */
export function apply(ctx: Context, rawConfig = {}): () => void {
  const settings = ctx.settings.register(QUOTA_ROUTER_SETTINGS_NAMESPACE, Config, {
    base: rawConfig,
    applies: 'live',
    validate: (value) => { resolveConfig(value) },
  })
  const runtime = new WeakMap<object, RuntimeDecision>()
  const cooldowns = new Map<string, number>()
  const validated = new Map<string, RouteTarget>()
  /** sessionId → the source tier of the agent's active route (usage attribution). */
  const usageTiers = new Map<string, SourceTier>()
  let validationEpoch = 0
  const selections = new WeakMap<object, () => void>()
  const selectionDisposers = new Set<() => void>()
  let ledger = new Ledger(200)

  const config = () => resolveConfig((ctx.settings.describe().find((entry) => entry.ns === QUOTA_ROUTER_SETTINGS_NAMESPACE)?.user ?? rawConfig) as typeof rawConfig)
  const candidateId = (profileId: string, candidateIndex: number): string => `${profileId}:${candidateIndex}`
  const validateCandidates = async (): Promise<void> => {
    const epoch = ++validationEpoch
    const next = new Map<string, RouteTarget>()
    const cfg = config()
    for (const profile of cfg.profiles) {
      for (const [candidateIndex, candidate] of profile.candidates.entries()) {
        try {
          next.set(candidateId(profile.id, candidateIndex), await resolveTarget(ctx.llm as unknown as NativeLlm, selectionOf(candidate)))
        } catch (error) {
          ctx.logger.warn('[dsh-quota-router] profile=%s candidate=%s is unavailable: %s', profile.id, candidateIndex + 1, error instanceof Error ? error.message : String(error))
        }
      }
    }
    if (epoch !== validationEpoch) return
    validated.clear()
    for (const [key, target] of next) validated.set(key, target)
  }
  const isCoolingDown = (candidate: ResolvedCandidate): boolean => {
    const until = cooldowns.get(routeKey(selectionOf(candidate))) ?? 0
    if (until <= Date.now()) {
      cooldowns.delete(routeKey(selectionOf(candidate)))
      return false
    }
    return true
  }
  const isSelectable = (candidate: ResolvedCandidate): boolean => {
    if (isCoolingDown(candidate)) return false
    return [...validated.values()].some((target) => equal(target, selectionOf(candidate)))
  }
  const isBlocked = (candidate: ResolvedCandidate): boolean => !isSelectable(candidate)
  const ensureSubagentSelection = (agent: RuntimeAgent): void => {
    if (agent.session.header.origin !== 'subagent' || selections.has(agent)) return
    const selection: ModelSelectionRef = {
      get current() {
        const logged = agent.session.requestHeader()?.config
        if (logged === undefined) return undefined
        return { provider: logged.provider, model: logged.model, ...(logged.reasoningEffort === undefined ? {} : { reasoningEffort: ReasoningEffortId(String(logged.reasoningEffort)) }) }
      },
      assembled: undefined,
    }
    const disposeInstalled = installModelSelection(agent.ctx, selection)
    const dispose = (): void => { disposeInstalled(); selectionDisposers.delete(dispose) }
    selections.set(agent, dispose)
    selectionDisposers.add(dispose)
  }
  const record = (agent: RuntimeAgent, value: RuntimeDecision, reason: DecisionReason, failureCode?: string): void => {
    ledger.append(String(agent.id), value.decision, value.profile.candidates.length, reason, failureCode)
    const route = value.decision.selection
    ctx.logger.info('[dsh-quota-router] profile=%s candidate=%s/%s route=%s/%s tier=%s reason=%s%s',
      value.decision.profileId, value.decision.candidateIndex + 1, value.profile.candidates.length,
      route.provider, route.model, value.decision.sourceTier, reason,
      failureCode === undefined ? '' : ` failure=${failureCode}`)
  }
  const selectAndApply = (agent: RuntimeAgent, profile: ResolvedProfile, decision: RouteDecision, reason: DecisionReason, failureCode?: string): boolean => {
    const target = validated.get(candidateId(profile.id, decision.candidateIndex))
    if (target === undefined) {
      ctx.logger.warn('[dsh-quota-router] profile=%s candidate=%s has not passed native route validation', profile.id, decision.candidateIndex + 1)
      return false
    }
    const state: RuntimeDecision = { profile, decision: { ...decision, selection: target }, transientFailures: 0 }
    runtime.set(agent, state)
    usageTiers.set(String(agent.session.id), state.decision.sourceTier)
    ensureSubagentSelection(agent)
    applySelection(agent, target)
    record(agent, state, reason, failureCode)
    return true
  }
  const routeIncoming = (payload: { agent: RuntimeAgent; message: { source: { kind: string }; content?: Array<{ type?: string; text?: string }> } }): void => {
    if (payload.message.source.kind !== 'user') return
    const cfg = config()
    if (!cfg.enabled) return
    const profile = matchProfile(cfg.profiles, textOf(payload.message), cfg.matchCase)
    if (profile === undefined) return
    const decision = initialDecision(profile, isBlocked)
    if (decision === undefined) {
      ctx.logger.warn('[dsh-quota-router] profile=%s has no healthy auto-eligible candidate', profile.id)
      return
    }
    if (!selectAndApply(payload.agent, profile, decision, 'initial')) return
  }
  const onFailure = async (payload: { agent: RuntimeAgent; turn: string; failure: { code?: string; status?: number }; signal?: AbortSignal }, next: () => unknown): Promise<unknown> => {
    const state = runtime.get(payload.agent)
    if (state === undefined) return next()
    const kind = classifyFailure(payload.failure)
    if (kind === 'other') return next()
    if (kind === 'transient') {
      state.transientFailures += 1
      const cfg = config()
      if (state.transientFailures < cfg.transientFailureThreshold) return next()
      const until = Date.now() + cfg.cooldownMs
      cooldowns.set(routeKey(state.decision.selection), until)
      ctx.logger.warn('[dsh-quota-router] cooldown route=%s until=%s failures=%s', routeKey(state.decision.selection), new Date(until).toISOString(), state.transientFailures)
    }
    const following = nextDecision(state.profile, state.decision, isBlocked, payload.turn)
    if (following === undefined) {
      ctx.logger.warn('[dsh-quota-router] profile=%s exhausted candidates after %s', state.profile.id, payload.failure.code ?? 'unknown')
      return next()
    }
    const reason: DecisionReason = kind === 'transient' ? 'cooldown' : 'fallback'
    const changed = selectAndApply(payload.agent, state.profile, following, reason, payload.failure.code)
    if (!changed) return next()
    // DSH re-enters agent/request for this turn; that listener below applies the runtime decision.
    return { kind: 'retry' }
  }
  const onRequest = async (payload: { agent: RuntimeAgent; turn: string }, next: () => Promise<{ provider: string; model: string; reasoningEffort?: unknown } | undefined>): Promise<{ provider: string; model: string; reasoningEffort?: unknown } | undefined> => {
    const base = await next()
    const state = runtime.get(payload.agent)
    if (base === undefined || state === undefined) return base
    const target = state.decision.selection
    return {
      ...base,
      provider: target.provider,
      model: target.model,
      ...(target.reasoningEffort === undefined ? {} : { reasoningEffort: ReasoningEffortId(target.reasoningEffort) }),
    }
  }
  const onSessionEvent = (session: { id: unknown }, event: { type?: string; data?: { usage?: { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number; reasoningTokens?: number } } }): void => {
    if (event.type !== 'assistant/message') return
    const usage = event.data?.usage
    if (usage === undefined) return
    const tier = usageTiers.get(String(session.id))
    if (tier === undefined) return
    ledger.recordUsage(tier, usage)
  }

  const anyCtx = ctx as unknown as { on(event: string, handler: (...args: never[]) => unknown): () => void; tools: { register(tool: unknown): () => void } }
  const disposeIncoming = anyCtx.on('agent/inbox/inserted', routeIncoming as never)
  const disposeFailure = anyCtx.on('agent/request-error', onFailure as never)
  const disposeRequest = anyCtx.on('agent/request', onRequest as never)
  const disposeSessionEvent = anyCtx.on('session/event', onSessionEvent as never)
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
  })

  void validateCandidates()
  const disposeWatch = settings.watch(() => {
    const cfg = config()
    ledger = new Ledger(cfg.ledgerLimit)
    void validateCandidates()
  })
  const disposeAdaptersUpdated = anyCtx.on('llm/adapters-updated', () => { void validateCandidates() })
  return () => {
    disposeIncoming(); disposeFailure(); disposeRequest(); disposeSessionEvent(); disposeStatus(); disposeWatch(); disposeAdaptersUpdated()
    for (const dispose of [...selectionDisposers]) dispose()
  }
}
