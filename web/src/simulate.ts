import { resolveConfig } from '../../src/config.ts'
import {
  classifyFailure,
  initialDecision,
  isRefusalFailure,
  matchProfile,
  nextDecision,
  resolveCooldownMs,
} from '../../src/router.ts'
import {
  effectiveCandidateOrder,
  effectiveCandidatePriority,
  isInPeakWindow,
  isScheduleBlocked,
} from '../../src/schedule.ts'
import type {
  FailureInfo,
  ProfileConfig,
  QuotaRouterConfig,
  ResolvedCandidate,
  ResolvedProfile,
  ResolvedQuotaRouterConfig,
  ResolvedSource,
  RouteDecision,
  RouteReceiptType,
  SourceConfig,
  SourceScheduleConfig,
  SourceTier,
} from '../../src/types.ts'

export type FaultKind = 'ok' | 'rate_limit' | 'quota' | 'auth' | '402' | 'content_refused'

export interface FaultConfig {
  kind: FaultKind
  retryAfterSeconds?: number
}

export type FaultInput = FaultKind | FaultConfig

export interface SimulateInput {
  config: QuotaRouterConfig
  message: string
  now: number
  faults: Record<string, FaultInput>
  budgetUsed?: Record<string, number>
  stickySourceId?: string
}

export type ChainCandidateStatus =
  | 'auto'
  | 'skipped-paid'
  | 'manual'
  | 'peak-deprioritized'
  | 'peak-blocked'
  | 'budget-blocked'
  | 'cooling-down'
  | 'disabled'

export interface SimulatedChainItem {
  sourceId: string
  provider: string
  model: string
  tier: SourceTier
  priority: number
  effectivePriority: number
  status: ChainCandidateStatus
}

export type TraceState =
  | 'Healthy'
  | 'Retrying'
  | 'Cooldown'
  | 'HorizontalFallback'
  | 'VerticalEscalation'
  | 'Completed'
  | 'Exhausted'

export interface SimulatedTraceStep {
  state: TraceState
  sourceId?: string
  detail: string
}

export interface SimulatedReceipt {
  eventType: RouteReceiptType
  profileId: string
  route?: string
  failureCode?: string
  cooldownMs?: number
}

export interface SimulateResult {
  profileId?: string
  escalatedFrom?: string
  chain: SimulatedChainItem[]
  trace: SimulatedTraceStep[]
  receipts: SimulatedReceipt[]
  finalRoute?: string
  errors: string[]
}

export interface SimulatorPreset {
  id: string
  name: string
  nameZh: string
  description: string
  descriptionZh: string
  message: string
  timeMode: 'peak' | 'offpeak' | 'holiday'
  faults: Record<string, FaultConfig>
  budgetUsed: Record<string, number>
  stickySourceId?: string
  config: QuotaRouterConfig
}

function normalizeFault(input: FaultInput | undefined): FaultConfig {
  if (input === undefined) return { kind: 'ok' }
  if (typeof input === 'string') return { kind: input }
  return input
}

function buildFailureInfo(fault: FaultConfig): FailureInfo {
  switch (fault.kind) {
    case 'rate_limit': {
      const info: FailureInfo = {
        code: 'RATE_LIMIT',
        status: 429,
        message: '429 Too Many Requests',
      }
      if (fault.retryAfterSeconds !== undefined && Number.isFinite(fault.retryAfterSeconds) && fault.retryAfterSeconds > 0) {
        info.retryAfterMs = fault.retryAfterSeconds * 1000
      }
      return info
    }
    case 'quota':
      return {
        code: 'QUOTA',
        status: 402,
        message: 'Quota exceeded',
      }
    case 'auth':
      return {
        code: 'AUTH',
        status: 401,
        message: '401 Unauthorized',
      }
    case '402':
      return {
        code: 'ACCOUNT_QUOTA',
        status: 402,
        message: '402 Payment Required',
      }
    case 'content_refused':
      return {
        code: 'CONTENT_REFUSED',
        status: 400,
        message: 'Content policy refusal',
      }
    default:
      return {}
  }
}

function formatRoute(candidate: Pick<ResolvedCandidate, 'provider' | 'model'>): string {
  return `${candidate.provider}/${candidate.model}`
}

function isBudgetExceeded(
  candidate: ResolvedCandidate,
  resolved: ResolvedQuotaRouterConfig,
  budgetUsed: Record<string, number>,
): boolean {
  const sourceLimit = resolved.dailyTokenBudget[candidate.sourceId]
  const tierLimit = resolved.dailyTokenBudget[candidate.sourceTier]
  const sourceUsed = budgetUsed[candidate.sourceId] ?? 0
  const tierUsed = budgetUsed[candidate.sourceTier] ?? 0
  if (sourceLimit !== undefined && sourceUsed >= sourceLimit) return true
  if (tierLimit !== undefined && tierUsed >= tierLimit) return true
  return false
}

function isCandidateBudgetBlocked(
  candidate: ResolvedCandidate,
  resolved: ResolvedQuotaRouterConfig,
  budgetUsed: Record<string, number>,
): boolean {
  if (resolved.budgetAction !== 'block') return false
  return isBudgetExceeded(candidate, resolved, budgetUsed)
}

function computeStatus(
  candidate: ResolvedCandidate,
  source: ResolvedSource | undefined,
  resolved: ResolvedQuotaRouterConfig,
  now: number,
  coolingDown: ReadonlySet<string>,
  budgetUsed: Record<string, number>,
): ChainCandidateStatus {
  if (source !== undefined && !source.enabled) return 'disabled'
  if (candidate.sourceTier === 'manual' || candidate.sourceTier === 'emergency') return 'manual'
  if (candidate.sourceTier === 'paid' && !resolved.allowPaidFallback) return 'skipped-paid'
  if (!candidate.autoEligible) return 'disabled'
  if (isScheduleBlocked(candidate, now)) return 'peak-blocked'
  if (isCandidateBudgetBlocked(candidate, resolved, budgetUsed)) return 'budget-blocked'
  if (coolingDown.has(candidate.sourceId)) return 'cooling-down'
  if (isInPeakWindow(candidate.schedule, now) && (candidate.schedule?.action ?? 'deprioritize') === 'deprioritize') {
    return 'peak-deprioritized'
  }
  return 'auto'
}

function buildChain(
  profile: ResolvedProfile,
  resolved: ResolvedQuotaRouterConfig,
  now: number,
  coolingDown: ReadonlySet<string>,
  budgetUsed: Record<string, number>,
): SimulatedChainItem[] {
  const sourceById = new Map(resolved.sources.map((s) => [s.id, s]))
  const ordered = effectiveCandidateOrder(profile, now)
  return ordered.map((candidate) => ({
    sourceId: candidate.sourceId,
    provider: candidate.provider,
    model: candidate.model,
    tier: candidate.sourceTier,
    priority: candidate.priority,
    effectivePriority: effectiveCandidatePriority(candidate, now),
    status: computeStatus(candidate, sourceById.get(candidate.sourceId), resolved, now, coolingDown, budgetUsed),
  }))
}

export function simulate(input: SimulateInput): SimulateResult {
  let resolved: ResolvedQuotaRouterConfig
  try {
    resolved = resolveConfig(input.config)
  } catch (error) {
    return {
      chain: [],
      trace: [],
      receipts: [],
      errors: [error instanceof Error ? error.message : String(error)],
    }
  }

  if (!resolved.enabled) {
    return {
      chain: [],
      trace: [],
      receipts: [],
      errors: [],
    }
  }

  const matched = matchProfile(resolved.profiles, input.message, resolved.matchCase)
  if (matched === undefined) {
    return {
      chain: [],
      trace: [],
      receipts: [],
      errors: [],
    }
  }

  const budgetUsed = input.budgetUsed ?? {}
  const coolingDown = new Set<string>()
  const escalatedFromSet = new Set<string>()
  const trace: SimulatedTraceStep[] = []
  const receipts: SimulatedReceipt[] = []

  const isBlocked = (candidate: ResolvedCandidate): boolean => {
    if (coolingDown.has(candidate.sourceId)) return true
    if (isScheduleBlocked(candidate, input.now)) return true
    if (isCandidateBudgetBlocked(candidate, resolved, budgetUsed)) return true
    return false
  }

  let activeProfile: ResolvedProfile = matched
  let escalatedFrom: string | undefined
  let keywordEscalated = false

  // Pre-selection keyword escalation (matches src/index.ts lines 481-495)
  if (
    activeProfile.escalateTo !== undefined
    && activeProfile.escalateKeywords !== undefined
    && activeProfile.escalateKeywords.length > 0
  ) {
    const haystack = resolved.matchCase ? input.message : input.message.toLowerCase()
    const hitKeyword = activeProfile.escalateKeywords.some((kw) =>
      haystack.includes(resolved.matchCase ? kw : kw.toLowerCase()),
    )
    if (hitKeyword) {
      const targetProfile = resolved.profiles.find((p) => p.id === activeProfile.escalateTo && p.enabled)
      if (targetProfile !== undefined) {
        escalatedFromSet.add(activeProfile.id)
        escalatedFrom = activeProfile.id
        activeProfile = targetProfile
        keywordEscalated = true
      }
    }
  }

  let orderedCandidates = effectiveCandidateOrder(activeProfile, input.now)
  let decision: RouteDecision | undefined

  // Sticky session cache affinity check (matches src/index.ts lines 512-529)
  const stickyEnabled = activeProfile.sticky ?? resolved.sessionCacheAffinity
  if (!keywordEscalated && stickyEnabled && input.stickySourceId !== undefined && input.stickySourceId.length > 0) {
    const stickyIndex = activeProfile.candidates.findIndex((c) => c.sourceId === input.stickySourceId)
    const stickyCandidate = stickyIndex >= 0 ? activeProfile.candidates[stickyIndex] : undefined
    if (stickyCandidate !== undefined && stickyCandidate.autoEligible && !isBlocked(stickyCandidate)) {
      decision = {
        profileId: activeProfile.id,
        candidateIndex: stickyIndex,
        selection: {
          provider: stickyCandidate.provider,
          model: stickyCandidate.model,
          ...(stickyCandidate.reasoningEffort === undefined ? {} : { reasoningEffort: stickyCandidate.reasoningEffort }),
        },
        sourceTier: stickyCandidate.sourceTier,
      }
    }
  }

  if (decision === undefined) {
    decision = initialDecision(activeProfile, isBlocked, undefined, orderedCandidates)
  }

  if (decision === undefined) {
    trace.push({
      state: 'Exhausted',
      detail: `No eligible candidate available for profile "${activeProfile.id}"`,
    })
    receipts.push({
      eventType: 'failed',
      profileId: activeProfile.id,
    })
    return {
      profileId: activeProfile.id,
      ...(escalatedFrom === undefined ? {} : { escalatedFrom }),
      chain: buildChain(activeProfile, resolved, input.now, coolingDown, budgetUsed),
      trace,
      receipts,
      errors: [],
    }
  }

  const initialCandidate = activeProfile.candidates[decision.candidateIndex]
  if (initialCandidate !== undefined) {
    const route = formatRoute(initialCandidate)
    if (keywordEscalated && escalatedFrom !== undefined) {
      trace.push({
        state: 'VerticalEscalation',
        sourceId: initialCandidate.sourceId,
        detail: `escalateKeywords matched; escalated ${escalatedFrom} -> ${activeProfile.id} (${route})`,
      })
      receipts.push({
        eventType: 'escalated',
        profileId: activeProfile.id,
        route,
      })
    } else {
      const stickyNote = stickyEnabled && input.stickySourceId === initialCandidate.sourceId ? ' (sticky)' : ''
      trace.push({
        state: 'Healthy',
        sourceId: initialCandidate.sourceId,
        detail: `Selected ${initialCandidate.sourceId} (${route})${stickyNote}`,
      })
      receipts.push({
        eventType: 'selected',
        profileId: activeProfile.id,
        route,
      })
    }
  }

  let turnFailures = 0
  const candidateFailures = new Map<string, number>()
  const MAX_STEPS = 50

  for (let step = 0; step < MAX_STEPS; step += 1) {
    const currentCandidate = activeProfile.candidates[decision.candidateIndex]
    if (currentCandidate === undefined) break

    const route = formatRoute(currentCandidate)
    const fault = normalizeFault(input.faults[currentCandidate.sourceId])

    if (fault.kind === 'ok') {
      trace.push({
        state: 'Completed',
        sourceId: currentCandidate.sourceId,
        detail: `Request succeeded via ${currentCandidate.sourceId} (${route})`,
      })
      receipts.push({
        eventType: 'completed',
        profileId: activeProfile.id,
        route,
      })
      return {
        profileId: activeProfile.id,
        ...(escalatedFrom === undefined ? {} : { escalatedFrom }),
        chain: buildChain(activeProfile, resolved, input.now, coolingDown, budgetUsed),
        trace,
        receipts,
        finalRoute: route,
        errors: [],
      }
    }

    const failureInfo = buildFailureInfo(fault)
    const failureKind = classifyFailure(failureInfo)
    const failureCode = failureInfo.code ?? 'ERROR'

    if (failureKind === 'other') {
      const receiptType: RouteReceiptType = isRefusalFailure(failureInfo) ? 'refused' : 'failed'
      trace.push({
        state: 'Exhausted',
        sourceId: currentCandidate.sourceId,
        detail: `${failureCode} on ${currentCandidate.sourceId} (${receiptType}; not counted toward escalation)`,
      })
      receipts.push({
        eventType: receiptType,
        profileId: activeProfile.id,
        route,
        failureCode,
      })
      return {
        profileId: activeProfile.id,
        ...(escalatedFrom === undefined ? {} : { escalatedFrom }),
        chain: buildChain(activeProfile, resolved, input.now, coolingDown, budgetUsed),
        trace,
        receipts,
        errors: [],
      }
    }

    turnFailures += 1

    if (failureKind === 'stable' && resolved.stableCooldownMs > 0) {
      const cooldownMs = resolveCooldownMs(failureInfo, resolved.stableCooldownMs, input.now)
      coolingDown.add(currentCandidate.sourceId)
      trace.push({
        state: 'Cooldown',
        sourceId: currentCandidate.sourceId,
        detail: `Opened ${Math.round(cooldownMs / 1000)}s stable cooldown on ${currentCandidate.sourceId} (${failureCode})`,
      })
      receipts.push({
        eventType: 'cooldown',
        profileId: activeProfile.id,
        route,
        failureCode,
        cooldownMs,
      })
    }

    if (failureKind === 'transient') {
      const prevFails = candidateFailures.get(currentCandidate.sourceId) ?? 0
      const nextFails = prevFails + 1
      candidateFailures.set(currentCandidate.sourceId, nextFails)

      if (nextFails < resolved.transientFailureThreshold) {
        trace.push({
          state: 'Retrying',
          sourceId: currentCandidate.sourceId,
          detail: `${failureCode} on ${currentCandidate.sourceId} (${nextFails}/${resolved.transientFailureThreshold} before cooldown)`,
        })
        receipts.push({
          eventType: 'retried',
          profileId: activeProfile.id,
          route,
          failureCode,
        })

        const escalateThreshold = activeProfile.escalateAfterFailures ?? 2
        if (
          activeProfile.escalateTo !== undefined
          && !escalatedFromSet.has(activeProfile.id)
          && turnFailures >= escalateThreshold
        ) {
          const targetProfile = resolved.profiles.find((p) => p.id === activeProfile.escalateTo && p.enabled)
          if (targetProfile !== undefined) {
            const targetOrdered = effectiveCandidateOrder(targetProfile, input.now)
            const escalatedDecision = initialDecision(targetProfile, isBlocked, undefined, targetOrdered)
            if (escalatedDecision !== undefined) {
              const targetCand = targetProfile.candidates[escalatedDecision.candidateIndex]
              const targetRoute = targetCand ? formatRoute(targetCand) : ''
              escalatedFromSet.add(activeProfile.id)
              escalatedFrom = escalatedFrom ?? activeProfile.id
              activeProfile = targetProfile
              orderedCandidates = targetOrdered
              decision = escalatedDecision
              turnFailures = 0
              trace.push({
                state: 'VerticalEscalation',
                ...(targetCand ? { sourceId: targetCand.sourceId } : {}),
                detail: `Escalated ${escalatedFrom} -> ${targetProfile.id} after ${escalateThreshold} failures (${targetRoute})`,
              })
              receipts.push({
                eventType: 'escalated',
                profileId: targetProfile.id,
                ...(targetRoute ? { route: targetRoute } : {}),
                failureCode,
              })
              continue
            }
          }
        }
        continue
      }

      // Threshold reached -> open cooldown
      const cooldownMs = resolveCooldownMs(failureInfo, resolved.cooldownMs, input.now)
      coolingDown.add(currentCandidate.sourceId)
      trace.push({
        state: 'Cooldown',
        sourceId: currentCandidate.sourceId,
        detail: `Opened ${Math.round(cooldownMs / 1000)}s cooldown on ${currentCandidate.sourceId} (${failureCode})`,
      })
      receipts.push({
        eventType: 'cooldown',
        profileId: activeProfile.id,
        route,
        failureCode,
        cooldownMs,
      })
    }

    // Check vertical escalation vs horizontal fallback
    const following = nextDecision(activeProfile, decision, isBlocked, undefined, orderedCandidates)
    const escalateThreshold = activeProfile.escalateAfterFailures ?? 2

    if (
      activeProfile.escalateTo !== undefined
      && !escalatedFromSet.has(activeProfile.id)
      && (turnFailures >= escalateThreshold || following === undefined)
    ) {
      const targetProfile = resolved.profiles.find((p) => p.id === activeProfile.escalateTo && p.enabled)
      if (targetProfile !== undefined) {
        const targetOrdered = effectiveCandidateOrder(targetProfile, input.now)
        const escalatedDecision = initialDecision(targetProfile, isBlocked, undefined, targetOrdered)
        if (escalatedDecision !== undefined) {
          const targetCand = targetProfile.candidates[escalatedDecision.candidateIndex]
          const targetRoute = targetCand ? formatRoute(targetCand) : ''
          escalatedFromSet.add(activeProfile.id)
          escalatedFrom = escalatedFrom ?? activeProfile.id
          activeProfile = targetProfile
          orderedCandidates = targetOrdered
          decision = escalatedDecision
          turnFailures = 0
          trace.push({
            state: 'VerticalEscalation',
            ...(targetCand ? { sourceId: targetCand.sourceId } : {}),
            detail: `Escalated ${escalatedFrom} -> ${targetProfile.id} (${targetRoute})`,
          })
          receipts.push({
            eventType: 'escalated',
            profileId: targetProfile.id,
            ...(targetRoute ? { route: targetRoute } : {}),
            failureCode,
          })
          continue
        }
      }
    }

    if (following !== undefined) {
      const nextCand = activeProfile.candidates[following.candidateIndex]
      const nextRoute = nextCand ? formatRoute(nextCand) : ''
      decision = following
      trace.push({
        state: 'HorizontalFallback',
        ...(nextCand ? { sourceId: nextCand.sourceId } : {}),
        detail: `${failureCode} on ${currentCandidate.sourceId}; falling back to ${nextCand?.sourceId ?? 'next'} (${nextRoute})`,
      })
      receipts.push({
        eventType: 'fallback',
        profileId: activeProfile.id,
        ...(nextRoute ? { route: nextRoute } : {}),
        failureCode,
      })
      continue
    }

    // Exhausted
    trace.push({
      state: 'Exhausted',
      sourceId: currentCandidate.sourceId,
      detail: `All candidates exhausted after ${failureCode} on ${currentCandidate.sourceId}`,
    })
    receipts.push({
      eventType: 'failed',
      profileId: activeProfile.id,
      route,
      failureCode,
    })
    return {
      profileId: activeProfile.id,
      ...(escalatedFrom === undefined ? {} : { escalatedFrom }),
      chain: buildChain(activeProfile, resolved, input.now, coolingDown, budgetUsed),
      trace,
      receipts,
      errors: [],
    }
  }

  return {
    profileId: activeProfile.id,
    ...(escalatedFrom === undefined ? {} : { escalatedFrom }),
    chain: buildChain(activeProfile, resolved, input.now, coolingDown, budgetUsed),
    trace,
    receipts,
    errors: ['Simulation step limit reached'],
  }
}

// --- Hand-written YAML serializer ---

const YAML_PLAIN_UNSAFE_RE = /^$|^\s|\s$|[:#\[\]{}&*!|>'"%@`]|^(?:true|false|null|yes|no|on|off|~)$/i

function yamlScalar(value: string | number | boolean): string {
  if (typeof value === 'boolean' || typeof value === 'number') {
    return String(value)
  }
  if (YAML_PLAIN_UNSAFE_RE.test(value) || /^\d/.test(value)) {
    return JSON.stringify(value)
  }
  return value
}

function serializeSchedule(schedule: SourceScheduleConfig, indent: number): string[] {
  const pad = ' '.repeat(indent)
  const lines: string[] = []
  if (schedule.preset !== undefined) lines.push(`${pad}preset: ${yamlScalar(schedule.preset)}`)
  if (schedule.action !== undefined) lines.push(`${pad}action: ${yamlScalar(schedule.action)}`)
  if (schedule.peakPriority !== undefined) lines.push(`${pad}peakPriority: ${schedule.peakPriority}`)
  if (schedule.holidays !== undefined && schedule.holidays.length > 0) {
    lines.push(`${pad}holidays: [${schedule.holidays.map((d) => yamlScalar(d)).join(', ')}]`)
  }
  if (schedule.workdays !== undefined && schedule.workdays.length > 0) {
    lines.push(`${pad}workdays: [${schedule.workdays.map((d) => yamlScalar(d)).join(', ')}]`)
  }
  if (schedule.windows !== undefined && schedule.windows.length > 0) {
    lines.push(`${pad}windows:`)
    for (const win of schedule.windows) {
      lines.push(`${pad}  - start: ${yamlScalar(win.start)}`)
      lines.push(`${pad}    end: ${yamlScalar(win.end)}`)
      if (win.days !== undefined) lines.push(`${pad}    days: [${win.days.join(', ')}]`)
      if (win.timezone !== undefined) lines.push(`${pad}    timezone: ${yamlScalar(win.timezone)}`)
    }
  }
  return lines
}

function serializeSource(source: SourceConfig, indent: number): string[] {
  const pad = ' '.repeat(indent)
  const inner = ' '.repeat(indent + 2)
  const lines: string[] = []
  lines.push(`${pad}- id: ${yamlScalar(source.id)}`)
  lines.push(`${inner}provider: ${yamlScalar(source.provider)}`)
  if (source.name !== undefined && source.name.length > 0 && source.name !== source.id) {
    lines.push(`${inner}name: ${yamlScalar(source.name)}`)
  }
  lines.push(`${inner}tier: ${yamlScalar(source.tier)}`)
  lines.push(`${inner}priority: ${source.priority}`)
  if (source.enabled !== undefined) lines.push(`${inner}enabled: ${source.enabled}`)
  if (source.autoEligible !== undefined) lines.push(`${inner}autoEligible: ${source.autoEligible}`)
  if (source.sessionPinHeader !== undefined) lines.push(`${inner}sessionPinHeader: ${yamlScalar(source.sessionPinHeader)}`)
  if (source.schedule !== undefined) {
    const schedLines = serializeSchedule(source.schedule, indent + 4)
    if (schedLines.length > 0) {
      lines.push(`${inner}schedule:`)
      lines.push(...schedLines)
    }
  }
  return lines
}

function serializeProfile(profile: ProfileConfig, indent: number): string[] {
  const pad = ' '.repeat(indent)
  const inner = ' '.repeat(indent + 2)
  const lines: string[] = []
  lines.push(`${pad}- id: ${yamlScalar(profile.id)}`)
  if (profile.enabled !== undefined) lines.push(`${inner}enabled: ${profile.enabled}`)
  lines.push(`${inner}keywords: [${profile.keywords.map((k) => yamlScalar(k)).join(', ')}]`)
  lines.push(`${inner}modelBySource:`)
  for (const [srcId, target] of Object.entries(profile.modelBySource)) {
    if (typeof target === 'string') {
      lines.push(`${inner}  ${yamlScalar(srcId)}: ${yamlScalar(target)}`)
    } else {
      lines.push(`${inner}  ${yamlScalar(srcId)}:`)
      lines.push(`${inner}    model: ${yamlScalar(target.model)}`)
      if (target.reasoningEffort !== undefined) {
        lines.push(`${inner}    reasoningEffort: ${yamlScalar(target.reasoningEffort)}`)
      }
    }
  }
  if (profile.reasoningEffort !== undefined && profile.reasoningEffort.length > 0) {
    lines.push(`${inner}reasoningEffort: ${yamlScalar(profile.reasoningEffort)}`)
  }
  if (profile.sticky !== undefined) lines.push(`${inner}sticky: ${profile.sticky}`)
  if (profile.escalateTo !== undefined && profile.escalateTo.length > 0) {
    lines.push(`${inner}escalateTo: ${yamlScalar(profile.escalateTo)}`)
  }
  if (profile.escalateAfterFailures !== undefined) {
    lines.push(`${inner}escalateAfterFailures: ${profile.escalateAfterFailures}`)
  }
  if (profile.escalateKeywords !== undefined && profile.escalateKeywords.length > 0) {
    lines.push(`${inner}escalateKeywords: [${profile.escalateKeywords.map((k) => yamlScalar(k)).join(', ')}]`)
  }
  return lines
}

export function toYaml(config: QuotaRouterConfig): string {
  const lines: string[] = ['quota-router:']
  const pad = '  '
  if (config.enabled !== undefined) lines.push(`${pad}enabled: ${config.enabled}`)
  if (config.matchCase !== undefined) lines.push(`${pad}matchCase: ${config.matchCase}`)
  if (config.transientFailureThreshold !== undefined) {
    lines.push(`${pad}transientFailureThreshold: ${config.transientFailureThreshold}`)
  }
  if (config.cooldownMs !== undefined) lines.push(`${pad}cooldownMs: ${config.cooldownMs}`)
  if (config.stableCooldownMs !== undefined) lines.push(`${pad}stableCooldownMs: ${config.stableCooldownMs}`)
  if (config.ledgerLimit !== undefined) lines.push(`${pad}ledgerLimit: ${config.ledgerLimit}`)
  if (config.allowPaidFallback !== undefined) lines.push(`${pad}allowPaidFallback: ${config.allowPaidFallback}`)
  if (config.sessionCacheAffinity !== undefined) {
    lines.push(`${pad}sessionCacheAffinity: ${config.sessionCacheAffinity}`)
  }
  if (config.notifyOnSwitch !== undefined) lines.push(`${pad}notifyOnSwitch: ${config.notifyOnSwitch}`)
  if (config.dailyTokenBudget !== undefined && Object.keys(config.dailyTokenBudget).length > 0) {
    lines.push(`${pad}dailyTokenBudget:`)
    for (const [key, limit] of Object.entries(config.dailyTokenBudget)) {
      lines.push(`${pad}  ${yamlScalar(key)}: ${limit}`)
    }
  }
  if (config.budgetAction !== undefined) lines.push(`${pad}budgetAction: ${yamlScalar(config.budgetAction)}`)
  if (config.budgetTimezone !== undefined) lines.push(`${pad}budgetTimezone: ${yamlScalar(config.budgetTimezone)}`)
  if (config.sources !== undefined && config.sources.length > 0) {
    lines.push(`${pad}sources:`)
    for (const src of config.sources) {
      lines.push(...serializeSource(src, 4))
    }
  }
  if (config.profiles !== undefined && config.profiles.length > 0) {
    lines.push(`${pad}profiles:`)
    for (const prof of config.profiles) {
      lines.push(...serializeProfile(prof, 4))
    }
  }
  return `${lines.join('\n')}\n`
}

// --- Built-in Presets ---

export const PRESETS: readonly SimulatorPreset[] = [
  {
    id: 'peak-avoidance',
    name: 'Free pool + DeepSeek official peak avoidance',
    nameZh: '免费池 + DeepSeek 官方高峰避峰',
    description: 'Routes to free-best-router first, falls back to deepseek-official (deprioritized during CN peak hours).',
    descriptionZh: '优先走免费池 free-best-router，工作日高峰期自动将 deepseek-official 降权后置。',
    message: 'Help me refactor this TypeScript router',
    timeMode: 'peak',
    faults: {},
    budgetUsed: {},
    config: {
      enabled: true,
      allowPaidFallback: true,
      transientFailureThreshold: 2,
      cooldownMs: 60_000,
      sessionCacheAffinity: false,
      notifyOnSwitch: true,
      sources: [
        {
          id: 'free-best-router',
          provider: 'openrouter',
          tier: 'free',
          priority: 1,
          enabled: true,
        },
        {
          id: 'deepseek-official',
          provider: 'deepseek',
          tier: 'paid',
          priority: 2,
          enabled: true,
          schedule: {
            preset: 'cn-deepseek-peak',
            action: 'deprioritize',
          },
        },
      ],
      profiles: [
        {
          id: 'coding',
          enabled: true,
          keywords: ['refactor', 'typescript', 'code', 'fix'],
          modelBySource: {
            'free-best-router': 'deepseek/deepseek-chat-v3:free',
            'deepseek-official': 'deepseek-chat',
          },
        },
      ],
    },
  },
  {
    id: 'vertical-escalation',
    name: 'coding -> hard-coding escalation',
    nameZh: 'coding -> hard-coding 纵向升级',
    description: 'Sticky routing on coding profile with automatic escalation to hard-coding on 2 failures or "deep-debug".',
    descriptionZh: 'coding 开启粘性缓存路由，连续失败 2 次或命中 deep-debug 关键词时自动升级至 hard-coding。',
    message: 'Please run deep-debug on this race condition',
    timeMode: 'offpeak',
    faults: {},
    budgetUsed: {},
    config: {
      enabled: true,
      allowPaidFallback: true,
      transientFailureThreshold: 2,
      cooldownMs: 60_000,
      sessionCacheAffinity: true,
      notifyOnSwitch: true,
      sources: [
        {
          id: 'opencode-go',
          provider: 'opencode-go',
          tier: 'subscription',
          priority: 1,
          enabled: true,
        },
        {
          id: 'token-share',
          provider: 'token-share',
          tier: 'paid',
          priority: 2,
          enabled: true,
        },
      ],
      profiles: [
        {
          id: 'coding',
          enabled: true,
          keywords: ['debug', 'race', 'code', 'fix'],
          sticky: true,
          escalateTo: 'hard-coding',
          escalateAfterFailures: 2,
          escalateKeywords: ['deep-debug'],
          modelBySource: {
            'opencode-go': 'mimo-v2.5',
            'token-share': 'gpt-5.6-luna',
          },
        },
        {
          id: 'hard-coding',
          enabled: true,
          keywords: ['architecture', 'hard-coding'],
          sticky: true,
          modelBySource: {
            'opencode-go': 'deepseek-r1',
            'token-share': 'gpt-5.6-terra',
          },
        },
      ],
    },
  },
  {
    id: 'daily-budget-guard',
    name: 'Daily budget guard',
    nameZh: '每日 Token 预算保护',
    description: 'Blocks a subscription source once its dailyTokenBudget is reached and fails over to backup.',
    descriptionZh: '订阅源达到 dailyTokenBudget 上限后自动阻断（block）并切换至备用源。',
    message: 'Summarize the design doc',
    timeMode: 'offpeak',
    faults: {},
    budgetUsed: {
      'sub-primary': 120_000,
    },
    config: {
      enabled: true,
      allowPaidFallback: false,
      transientFailureThreshold: 2,
      cooldownMs: 60_000,
      budgetAction: 'block',
      dailyTokenBudget: {
        'sub-primary': 100_000,
      },
      sources: [
        {
          id: 'sub-primary',
          provider: 'claude-sub',
          tier: 'subscription',
          priority: 1,
          enabled: true,
        },
        {
          id: 'free-backup',
          provider: 'openrouter',
          tier: 'free',
          priority: 2,
          enabled: true,
        },
      ],
      profiles: [
        {
          id: 'general',
          enabled: true,
          keywords: ['summarize', 'doc', 'write'],
          modelBySource: {
            'sub-primary': 'claude-sonnet-4',
            'free-backup': 'deepseek/deepseek-chat-v3:free',
          },
        },
      ],
    },
  },
]
