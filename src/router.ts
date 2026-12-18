import type { FailureInfo, FailureKind, ResolvedCandidate, ResolvedProfile, RouteDecision, RouteTarget } from './types.ts'

const STABLE_CODES = new Set([
  'QUOTA', 'INSUFFICIENT_BALANCE', 'AUTH', 'UNAUTHORIZED', 'FORBIDDEN',
  'INVALID_CREDENTIAL', 'MISSING_CREDENTIAL', 'REJECTED',
  'ACCOUNT_QUOTA', 'ACCOUNT_SIGN_IN_REQUIRED', 'ACCOUNT_TOKEN_INVALID',
  'HTTP_402', 'PAYMENT_REQUIRED', 'BILLING',
])
const TRANSIENT_CODES = new Set(['RATE_LIMIT', 'TIMEOUT', 'SERVER', 'TRANSPORT', 'EMPTY_RESPONSE'])
const PROVIDER_ROUTING_EXHAUSTED = 'no allowed providers are available for the selected model'
const REFUSAL_MESSAGE_RE = /content[ _-]?(?:policy|filter|moderation|refus)|safety[ _-]?(?:policy|system)/i

type CandidateBlocked = (candidate: ResolvedCandidate, index: number) => boolean

export function selectionEquals(a: RouteTarget, b: RouteTarget): boolean {
  return a.provider === b.provider && a.model === b.model && (a.reasoningEffort ?? '') === (b.reasoningEffort ?? '')
}

export function matchProfile(profiles: readonly ResolvedProfile[], message: string, matchCase: boolean): ResolvedProfile | undefined {
  if (message.length === 0) return undefined
  const haystack = matchCase ? message : message.toLowerCase()
  for (const profile of profiles) {
    if (!profile.enabled) continue
    if (profile.keywords.some((keyword) => haystack.includes(matchCase ? keyword : keyword.toLowerCase()))) return profile
  }
  return undefined
}

export function classifyFailure(failure: FailureInfo): FailureKind {
  const code = failure.code?.toUpperCase() ?? ''
  const lowerMsg = failure.message?.toLowerCase() ?? ''
  const providerRoutingExhausted = code === 'INVALID_REQUEST' && lowerMsg.includes(PROVIDER_ROUTING_EXHAUSTED)
  const billingMessage = (code === 'INVALID_REQUEST' || failure.status === 400) && (
    lowerMsg.includes('credit balance is too low')
    || lowerMsg.includes('insufficient balance')
    || lowerMsg.includes('insufficient_quota')
  )
  if (
    STABLE_CODES.has(code)
    || providerRoutingExhausted
    || billingMessage
    || failure.status === 401
    || failure.status === 402
    || failure.status === 403
  ) return 'stable'
  if (TRANSIENT_CODES.has(code) || failure.status === 429 || (failure.status !== undefined && failure.status >= 500 && failure.status <= 599)) return 'transient'
  return 'other'
}

export function isRefusalFailure(failure: FailureInfo): boolean {
  const code = failure.code?.toUpperCase() ?? ''
  if (code === 'CONTENT_REFUSED' || code === 'CONTENT_FILTER') return true
  if ((code === 'INVALID_REQUEST' || failure.status === 400) && failure.message !== undefined) {
    return REFUSAL_MESSAGE_RE.test(failure.message)
  }
  return false
}

const MIN_COOLDOWN_MS = 5_000
const MAX_COOLDOWN_MS = 600_000
const NUMERIC_HEADER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/

function clampCooldownMs(ms: number): number {
  return Math.min(MAX_COOLDOWN_MS, Math.max(MIN_COOLDOWN_MS, ms))
}

export function resolveCooldownMs(failure: FailureInfo, defaultCooldownMs: number, now = Date.now()): number {
  if (failure.retryAfterMs !== undefined && Number.isFinite(failure.retryAfterMs) && failure.retryAfterMs > 0) {
    return clampCooldownMs(failure.retryAfterMs)
  }
  if (failure.headers !== undefined) {
    let rawHeader: string | undefined
    for (const [key, value] of Object.entries(failure.headers)) {
      if (key.toLowerCase() === 'retry-after' && typeof value === 'string') {
        rawHeader = value.trim()
        break
      }
    }
    if (rawHeader !== undefined && rawHeader.length > 0) {
      if (NUMERIC_HEADER_RE.test(rawHeader)) {
        const seconds = Number(rawHeader)
        if (Number.isFinite(seconds) && seconds > 0) {
          return clampCooldownMs(Math.round(seconds * 1000))
        }
        return defaultCooldownMs
      }
      const parsed = Date.parse(rawHeader)
      if (Number.isFinite(parsed) && parsed > now) {
        return clampCooldownMs(parsed - now)
      }
    }
  }
  return defaultCooldownMs
}

export function routeKey(target: RouteTarget): string {
  return JSON.stringify([target.provider, target.model, target.reasoningEffort ?? ''])
}

export function chooseCandidate(
  profile: ResolvedProfile,
  fromIndex: number,
  isBlocked: CandidateBlocked,
  orderedCandidates?: readonly ResolvedCandidate[],
): { index: number; candidate: ResolvedCandidate } | undefined {
  const list = orderedCandidates ?? profile.candidates
  for (let pos = Math.max(0, fromIndex); pos < list.length; pos += 1) {
    const candidate = list[pos]
    if (candidate === undefined) continue
    const index = orderedCandidates === undefined
      ? pos
      : profile.candidates.findIndex((c) => c === candidate || c.sourceId === candidate.sourceId)
    if (index >= 0 && candidate.autoEligible && !isBlocked(candidate, index)) return { index, candidate }
  }
  return undefined
}

export function initialDecision(
  profile: ResolvedProfile,
  isBlocked: CandidateBlocked,
  turn?: string | number,
  orderedCandidates?: readonly ResolvedCandidate[],
): RouteDecision | undefined {
  const hit = chooseCandidate(profile, 0, isBlocked, orderedCandidates)
  if (hit === undefined) return undefined
  return {
    profileId: profile.id,
    candidateIndex: hit.index,
    selection: { provider: hit.candidate.provider, model: hit.candidate.model, ...(hit.candidate.reasoningEffort === undefined ? {} : { reasoningEffort: hit.candidate.reasoningEffort }) },
    sourceTier: hit.candidate.sourceTier,
    ...(turn === undefined ? {} : { turn }),
  }
}

export function nextDecision(
  profile: ResolvedProfile,
  current: RouteDecision,
  isBlocked: CandidateBlocked,
  turn?: string | number,
  orderedCandidates?: readonly ResolvedCandidate[],
): RouteDecision | undefined {
  let fromPos = current.candidateIndex + 1
  if (orderedCandidates !== undefined) {
    const currentCandidate = profile.candidates[current.candidateIndex]
    const currentPos = currentCandidate === undefined
      ? -1
      : orderedCandidates.findIndex((c) => c === currentCandidate || c.sourceId === currentCandidate.sourceId)
    fromPos = currentPos < 0 ? 0 : currentPos + 1
  }
  const hit = chooseCandidate(profile, fromPos, isBlocked, orderedCandidates)
  if (hit === undefined) return undefined
  return {
    profileId: profile.id,
    candidateIndex: hit.index,
    selection: { provider: hit.candidate.provider, model: hit.candidate.model, ...(hit.candidate.reasoningEffort === undefined ? {} : { reasoningEffort: hit.candidate.reasoningEffort }) },
    sourceTier: hit.candidate.sourceTier,
    ...(turn === undefined ? {} : { turn }),
  }
}
