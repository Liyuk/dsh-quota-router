import z from 'schemastery'
import type Schema from 'schemastery'
import { QuotaRouterError } from './errors.ts'
import type {
  ProfileConfig,
  QuotaRouterConfig,
  ResolvedCandidate,
  ResolvedProfile,
  ResolvedQuotaRouterConfig,
  ResolvedSource,
  RouteTarget,
  SourceConfig,
  SourceTier,
} from './types.ts'

const SOURCE_TIERS: readonly SourceTier[] = ['free', 'subscription', 'unlimited', 'quota', 'payg', 'paid', 'manual', 'emergency']

const sourceSchema = z.object({
  id: z.string(),
  provider: z.string(),
  name: z.string(),
  tier: z.string(),
  priority: z.number(),
  enabled: z.boolean(),
  autoEligible: z.boolean(),
})

const profileSchema = z.object({
  id: z.string(),
  enabled: z.boolean().default(true),
  keywords: z.array(z.string()).default([]),
  modelBySource: z.dict(z.any()).default({}),
  reasoningEffort: z.string(),
})

export const Config = z.object({
  enabled: z.boolean().default(true),
  matchCase: z.boolean().default(false),
  transientFailureThreshold: z.number().default(2),
  cooldownMs: z.number().default(60_000),
  ledgerLimit: z.number().default(200),
  sources: z.array(sourceSchema).default([]),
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

function source(raw: SourceConfig, index: number, ids: Set<string>): ResolvedSource {
  const path = `sources[${index}]`
  const id = text(raw.id, `${path}.id`)
  if (ids.has(id)) throw new QuotaRouterError('CONFIG', `duplicate source id "${id}"`)
  ids.add(id)
  const tierValue = tier(raw.tier, `${path}.tier`)
  const autoEligible = raw.autoEligible !== false && tierValue !== 'manual' && tierValue !== 'emergency' && raw.enabled !== false
  return {
    id,
    provider: text(raw.provider, `${path}.provider`),
    name: raw.name?.trim() || id,
    tier: tierValue,
    priority: raw.priority,
    enabled: raw.enabled !== false,
    autoEligible,
  }
}

function routeTargetOf(value: string | RouteTarget, path: string): { model: string; reasoningEffort?: string } {
  if (typeof value === 'string') return { model: text(value, path) }
  if (typeof value === 'object' && value !== null) {
    return {
      model: text(value.model, `${path}.model`),
      ...(value.reasoningEffort?.trim() ? { reasoningEffort: value.reasoningEffort.trim() } : {}),
    }
  }
  throw new QuotaRouterError('CONFIG', `${path} must be a model name string or { model, reasoningEffort? }`)
}

function profile(raw: ProfileConfig, index: number, ids: Set<string>): ResolvedProfile {
  const path = `profiles[${index}]`
  const id = text(raw.id, `${path}.id`)
  if (ids.has(id)) throw new QuotaRouterError('CONFIG', `duplicate profile id "${id}"`)
  ids.add(id)
  const keywords = (raw.keywords ?? []).map((value) => value.trim()).filter(Boolean)
  if (keywords.length === 0) throw new QuotaRouterError('CONFIG', `${path}.keywords must not be empty`)
  const modelBySource = raw.modelBySource ?? {}
  if (Object.keys(modelBySource).length === 0) throw new QuotaRouterError('CONFIG', `${path}.modelBySource must not be empty`)
  return { id, enabled: raw.enabled !== false, keywords, candidates: [] }
}

export function resolveConfig(raw: QuotaRouterConfig = {}): ResolvedQuotaRouterConfig {
  const threshold = raw.transientFailureThreshold ?? 2
  const cooldownMs = raw.cooldownMs ?? 60_000
  const ledgerLimit = raw.ledgerLimit ?? 200
  if (!Number.isInteger(threshold) || threshold < 1) throw new QuotaRouterError('CONFIG', 'transientFailureThreshold must be a positive integer')
  if (!Number.isFinite(cooldownMs) || cooldownMs < 1) throw new QuotaRouterError('CONFIG', 'cooldownMs must be positive')
  if (!Number.isInteger(ledgerLimit) || ledgerLimit < 1) throw new QuotaRouterError('CONFIG', 'ledgerLimit must be a positive integer')

  const sourceIds = new Set<string>()
  const sources = (raw.sources ?? []).map((value, index) => source(value, index, sourceIds))

  const profileIds = new Set<string>()
  const profiles = (raw.profiles ?? []).map((value, index) => profile(value, index, profileIds))

  // Expand each profile's modelBySource into a candidate list, ordered by the
  // global source-chain priority (lowest priority number first). provider is
  // taken from each source; model comes from the profile's modelBySource map.
  for (const profile of profiles) {
    const rawProfile = (raw.profiles ?? []).find((value) => value.id === profile.id)
    const bySource = rawProfile?.modelBySource ?? {}
    const ordered = [...sources]
      .sort((a, b) => a.priority - b.priority)
      .filter((s) => s.enabled && Object.prototype.hasOwnProperty.call(bySource, s.id))
    const candidates: ResolvedCandidate[] = ordered.map((s) => {
      const value = bySource[s.id]
      if (value === undefined) throw new QuotaRouterError('CONFIG', `profiles[${profile.id}].modelBySource[${s.id}] is missing`)
      const target = routeTargetOf(value, `profiles[${profile.id}].modelBySource[${s.id}]`)
      return {
        sourceId: s.id,
        provider: s.provider,
        model: target.model,
        ...(target.reasoningEffort ? { reasoningEffort: target.reasoningEffort } : {}),
        sourceTier: s.tier,
        autoEligible: s.autoEligible,
      }
    })
    profile.candidates = candidates
  }

  return {
    enabled: raw.enabled !== false,
    matchCase: raw.matchCase === true,
    transientFailureThreshold: threshold,
    cooldownMs,
    ledgerLimit,
    sources,
    profiles,
  }
}
