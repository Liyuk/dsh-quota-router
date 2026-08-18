import z from 'schemastery'
import type Schema from 'schemastery'
import { QuotaRouterError } from './errors.ts'
import type {
  CandidateConfig,
  ProfileConfig,
  QuotaRouterConfig,
  ResolvedCandidate,
  ResolvedProfile,
  ResolvedQuotaRouterConfig,
  SourceTier,
} from './types.ts'

const SOURCE_TIERS: readonly SourceTier[] = ['free', 'subscription', 'unlimited', 'quota', 'payg', 'paid', 'manual', 'emergency']

const targetSchema = z.object({
  provider: z.string(),
  model: z.string(),
  reasoningEffort: z.string(),
  sourceTier: z.string(),
  autoEligible: z.boolean(),
})

const profileSchema = z.object({
  id: z.string(),
  enabled: z.boolean().default(true),
  keywords: z.array(z.string()).default([]),
  candidates: z.array(targetSchema).default([]),
})

export const Config = z.object({
  enabled: z.boolean().default(true),
  matchCase: z.boolean().default(false),
  transientFailureThreshold: z.number().default(2),
  cooldownMs: z.number().default(60_000),
  ledgerLimit: z.number().default(200),
  profiles: z.array(profileSchema).default([]),
}) as unknown as Schema<QuotaRouterConfig> & ((value: QuotaRouterConfig) => QuotaRouterConfig)

function text(value: string | undefined, path: string): string {
  const normalized = value?.trim() ?? ''
  if (normalized.length === 0) throw new QuotaRouterError('CONFIG', `${path} must not be empty`)
  return normalized
}

function tier(value: string | undefined, path: string): SourceTier {
  const normalized = (value ?? 'subscription').trim() as SourceTier
  if (!SOURCE_TIERS.includes(normalized)) throw new QuotaRouterError('CONFIG', `${path} must be one of ${SOURCE_TIERS.join(', ')}`)
  return normalized
}

function candidate(raw: CandidateConfig, path: string): ResolvedCandidate {
  const sourceTier = tier(raw.sourceTier, `${path}.sourceTier`)
  const autoEligible = raw.autoEligible !== false && sourceTier !== 'manual' && sourceTier !== 'emergency'
  return {
    provider: text(raw.provider, `${path}.provider`),
    model: text(raw.model, `${path}.model`),
    ...(raw.reasoningEffort?.trim() ? { reasoningEffort: raw.reasoningEffort.trim() } : {}),
    sourceTier,
    autoEligible,
  }
}

function profile(raw: ProfileConfig, index: number, ids: Set<string>): ResolvedProfile {
  const path = `profiles[${index}]`
  const id = text(raw.id, `${path}.id`)
  if (ids.has(id)) throw new QuotaRouterError('CONFIG', `duplicate profile id "${id}"`)
  ids.add(id)
  const keywords = (raw.keywords ?? []).map((value) => value.trim()).filter(Boolean)
  if (keywords.length === 0) throw new QuotaRouterError('CONFIG', `${path}.keywords must not be empty`)
  const candidates = (raw.candidates ?? []).map((value, candidateIndex) => candidate(value, `${path}.candidates[${candidateIndex}]`))
  if (candidates.length === 0) throw new QuotaRouterError('CONFIG', `${path}.candidates must not be empty`)
  return { id, enabled: raw.enabled !== false, keywords, candidates }
}

export function resolveConfig(raw: QuotaRouterConfig = {}): ResolvedQuotaRouterConfig {
  const threshold = raw.transientFailureThreshold ?? 2
  const cooldownMs = raw.cooldownMs ?? 60_000
  const ledgerLimit = raw.ledgerLimit ?? 200
  if (!Number.isInteger(threshold) || threshold < 1) throw new QuotaRouterError('CONFIG', 'transientFailureThreshold must be a positive integer')
  if (!Number.isFinite(cooldownMs) || cooldownMs < 1) throw new QuotaRouterError('CONFIG', 'cooldownMs must be positive')
  if (!Number.isInteger(ledgerLimit) || ledgerLimit < 1) throw new QuotaRouterError('CONFIG', 'ledgerLimit must be a positive integer')
  const ids = new Set<string>()
  return {
    enabled: raw.enabled !== false,
    matchCase: raw.matchCase === true,
    transientFailureThreshold: threshold,
    cooldownMs,
    ledgerLimit,
    profiles: (raw.profiles ?? []).map((value, index) => profile(value, index, ids)),
  }
}
