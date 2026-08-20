import z from 'schemastery'
import type Schema from 'schemastery'
import { QuotaRouterError } from './errors.ts'
import type {
  ModelRouteConfig,
  ProfileConfig,
  QuotaRouterConfig,
  ResolvedCandidate,
  ResolvedProfile,
  ResolvedQuotaRouterConfig,
  ResolvedSource,
  SourceConfig,
  SourceTier,
} from './types.ts'

const SOURCE_TIERS: readonly SourceTier[] = ['free', 'subscription', 'unlimited', 'quota', 'payg', 'paid', 'manual', 'emergency']

const sourceSchema = z.object({
  id: z.string(),
  provider: z.string(),
  name: z.string().default(''),
  tier: z.string().default('subscription'),
  priority: z.number(),
  enabled: z.boolean().default(true),
  autoEligible: z.boolean().default(true),
})

const profileSchema = z.object({
  id: z.string(),
  enabled: z.boolean().default(true),
  keywords: z.array(z.string()).default([]),
  modelBySource: z.dict(z.any()).default({}),
  reasoningEffort: z.string().default(''),
})

export const Config = z.object({
  enabled: z.boolean().default(true),
  matchCase: z.boolean().default(false),
  transientFailureThreshold: z.number().default(2),
  cooldownMs: z.number().default(60_000),
  ledgerLimit: z.number().default(200),
  allowPaidFallback: z.boolean().default(false),
  sources: z.array(sourceSchema).default([]),
  profiles: z.array(profileSchema).default([]),
}) as unknown as Schema<QuotaRouterConfig> & ((value: QuotaRouterConfig) => QuotaRouterConfig)

function text(value: string | undefined, path: string): string {
  const normalized = value?.trim() ?? ''
  if (normalized.length === 0) throw new QuotaRouterError('CONFIG', `${path} must not be empty`)
  return normalized
}

function optionalText(value: string | undefined): string | undefined {
  const normalized = value?.trim() ?? ''
  return normalized.length === 0 ? undefined : normalized
}

function tier(value: string | undefined, path: string): SourceTier {
  const normalized = (value ?? 'subscription').trim() as SourceTier
  if (!SOURCE_TIERS.includes(normalized)) throw new QuotaRouterError('CONFIG', `${path} must be one of ${SOURCE_TIERS.join(', ')}`)
  return normalized
}

function source(raw: SourceConfig, index: number, ids: Set<string>, allowPaidFallback: boolean): ResolvedSource {
  const path = `sources[${index}]`
  const id = text(raw.id, `${path}.id`)
  if (ids.has(id)) throw new QuotaRouterError('CONFIG', `duplicate source id "${id}"`)
  ids.add(id)
  if (!Number.isSafeInteger(raw.priority) || raw.priority < 1) {
    throw new QuotaRouterError('CONFIG', `${path}.priority must be a positive integer`)
  }
  const tierValue = tier(raw.tier, `${path}.tier`)
  const enabled = raw.enabled !== false
  const autoEligible = enabled && raw.autoEligible !== false && tierValue !== 'manual' && tierValue !== 'emergency' && (tierValue !== 'paid' || allowPaidFallback)
  return {
    id,
    provider: text(raw.provider, `${path}.provider`),
    name: raw.name?.trim() || id,
    tier: tierValue,
    priority: raw.priority,
    enabled,
    autoEligible,
  }
}

function routeTargetOf(value: string | ModelRouteConfig, path: string): { model: string; reasoningEffort?: string } {
  if (typeof value === 'string') return { model: text(value, path) }
  if (typeof value === 'object' && value !== null) {
    const reasoningEffort = optionalText(value.reasoningEffort)
    return {
      model: text(value.model, `${path}.model`),
      ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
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
  const reasoningEffort = optionalText(raw.reasoningEffort)
  return {
    id,
    enabled: raw.enabled !== false,
    keywords,
    ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
    candidates: [],
  }
}

export function resolveConfig(raw: QuotaRouterConfig = {}): ResolvedQuotaRouterConfig {
  const threshold = raw.transientFailureThreshold ?? 2
  const cooldownMs = raw.cooldownMs ?? 60_000
  const ledgerLimit = raw.ledgerLimit ?? 200
  if (!Number.isSafeInteger(threshold) || threshold < 1) throw new QuotaRouterError('CONFIG', 'transientFailureThreshold must be a positive integer')
  if (!Number.isFinite(cooldownMs) || cooldownMs < 1) throw new QuotaRouterError('CONFIG', 'cooldownMs must be positive')
  if (!Number.isSafeInteger(ledgerLimit) || ledgerLimit < 1) throw new QuotaRouterError('CONFIG', 'ledgerLimit must be a positive integer')

  const allowPaidFallback = raw.allowPaidFallback === true
  const sourceIds = new Set<string>()
  const sources = (raw.sources ?? []).map((value, index) => source(value, index, sourceIds, allowPaidFallback))
  const sourceById = new Map(sources.map((value) => [value.id, value]))

  const profileIds = new Set<string>()
  const rawProfiles = raw.profiles ?? []
  const profiles = rawProfiles.map((value, index) => profile(value, index, profileIds))

  for (const [profileIndex, resolved] of profiles.entries()) {
    const rawProfile = rawProfiles[profileIndex]
    if (rawProfile === undefined) continue
    const bySource = rawProfile.modelBySource ?? {}
    for (const sourceId of Object.keys(bySource)) {
      if (!sourceById.has(sourceId)) {
        throw new QuotaRouterError('CONFIG', `profiles[${profileIndex}].modelBySource[${sourceId}] references an unknown source`)
      }
    }
    const orderedSources = sources
      .map((value, sourceIndex) => ({ value, sourceIndex }))
      .filter(({ value }) => Object.prototype.hasOwnProperty.call(bySource, value.id))
      .sort((a, b) => a.value.priority - b.value.priority || a.sourceIndex - b.sourceIndex)
    const candidates: ResolvedCandidate[] = orderedSources.map(({ value: source }) => {
      const mapped = bySource[source.id]
      if (mapped === undefined) throw new QuotaRouterError('CONFIG', `profiles[${profileIndex}].modelBySource[${source.id}] is missing`)
      const target = routeTargetOf(mapped, `profiles[${profileIndex}].modelBySource[${source.id}]`)
      const reasoningEffort = target.reasoningEffort ?? resolved.reasoningEffort
      return {
        sourceId: source.id,
        provider: source.provider,
        model: target.model,
        ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
        sourceTier: source.tier,
        autoEligible: source.autoEligible,
      }
    })
    resolved.candidates = candidates
  }

  return {
    enabled: raw.enabled !== false,
    matchCase: raw.matchCase === true,
    transientFailureThreshold: threshold,
    cooldownMs,
    ledgerLimit,
    allowPaidFallback,
    sources,
    profiles,
  }
}
