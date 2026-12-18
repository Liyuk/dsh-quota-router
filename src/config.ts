import z from '@deepseek-ai/schemastery'
import type Schema from '@deepseek-ai/schemastery'
import { QuotaRouterError } from './errors.ts'
import type {
  BudgetAction,
  ModelRouteConfig,
  PersistenceConfig,
  ProfileConfig,
  QuotaRouterConfig,
  ResolvedCandidate,
  ResolvedProfile,
  ResolvedQuotaRouterConfig,
  ResolvedSource,
  ScheduleAction,
  SchedulePreset,
  ScheduleWindowConfig,
  SourceConfig,
  SourceScheduleConfig,
  SourceTier,
} from './types.ts'

const SOURCE_TIERS: readonly SourceTier[] = ['free', 'subscription', 'unlimited', 'quota', 'payg', 'paid', 'manual', 'emergency']
const SCHEDULE_PRESETS: readonly SchedulePreset[] = ['cn-deepseek-peak']
const SCHEDULE_ACTIONS: readonly ScheduleAction[] = ['deprioritize', 'block']
const BUDGET_ACTIONS: readonly BudgetAction[] = ['block', 'warn']
const START_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const END_TIME_RE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const HEADER_NAME_RE = /^[A-Za-z0-9-]+$/

const scheduleWindowSchema = z.object({
  days: z.array(z.number()),
  start: z.string(),
  end: z.string(),
  timezone: z.string(),
})

const scheduleSchema = z.object({
  preset: z.string(),
  windows: z.array(scheduleWindowSchema),
  action: z.string(),
  peakPriority: z.number(),
  holidays: z.array(z.string()),
  workdays: z.array(z.string()),
})

const sourceSchema = z.object({
  id: z.string(),
  provider: z.string(),
  name: z.string().default(''),
  tier: z.string().default('subscription'),
  priority: z.number(),
  enabled: z.boolean().default(true),
  autoEligible: z.boolean().default(true),
  schedule: scheduleSchema,
  sessionPinHeader: z.string(),
})

const profileSchema = z.object({
  id: z.string(),
  enabled: z.boolean().default(true),
  keywords: z.array(z.string()).default([]),
  modelBySource: z.dict(z.any()).default({}),
  reasoningEffort: z.string().default(''),
  sticky: z.boolean(),
  escalateTo: z.string(),
  escalateAfterFailures: z.number(),
  escalateKeywords: z.array(z.string()),
})

const persistenceSchema = z.object({
  path: z.string(),
})

export const Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  matchCase: z.boolean().default(false).volatile(),
  transientFailureThreshold: z.number().default(2).volatile(),
  cooldownMs: z.number().default(60_000).volatile(),
  stableCooldownMs: z.number().default(900_000).volatile(),
  ledgerLimit: z.number().default(200).volatile(),
  allowPaidFallback: z.boolean().default(false).volatile(),
  sessionCacheAffinity: z.boolean().default(false).volatile(),
  dailyTokenBudget: z.dict(z.number()).default({}).volatile(),
  budgetAction: z.string().default('block').volatile(),
  budgetTimezone: z.string().default('UTC').volatile(),
  persistence: persistenceSchema.volatile(),
  notifyOnSwitch: z.boolean().default(false).volatile(),
  sources: z.array(sourceSchema).default([]).volatile(),
  profiles: z.array(profileSchema).default([]).volatile(),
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

function validateDateList(dates: readonly string[] | undefined, path: string): string[] | undefined {
  if (dates === undefined) return undefined
  return dates.map((value, index) => {
    const trimmed = value.trim()
    if (!DATE_RE.test(trimmed)) {
      throw new QuotaRouterError('CONFIG', `${path}[${index}] must be in YYYY-MM-DD format`)
    }
    const [yStr, mStr, dStr] = trimmed.split('-')
    const y = Number(yStr)
    const m = Number(mStr)
    const d = Number(dStr)
    const check = new Date(Date.UTC(y, m - 1, d))
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
      throw new QuotaRouterError('CONFIG', `${path}[${index}] is not a valid calendar date`)
    }
    return trimmed
  })
}

function resolveScheduleWindow(raw: ScheduleWindowConfig, path: string): ScheduleWindowConfig {
  const start = raw.start?.trim() ?? ''
  if (!START_TIME_RE.test(start)) {
    throw new QuotaRouterError('CONFIG', `${path}.start must be in HH:MM (00:00..23:59) format`)
  }
  const end = raw.end?.trim() ?? ''
  if (!END_TIME_RE.test(end)) {
    throw new QuotaRouterError('CONFIG', `${path}.end must be in HH:MM (00:00..23:59 or 24:00) format`)
  }
  let days: number[] | undefined
  if (raw.days !== undefined) {
    days = raw.days.map((day, idx) => {
      if (!Number.isSafeInteger(day) || day < 0 || day > 6) {
        throw new QuotaRouterError('CONFIG', `${path}.days[${idx}] must be an integer between 0 and 6`)
      }
      return day
    })
  }
  const timezone = optionalText(raw.timezone)
  if (timezone !== undefined) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    } catch {
      throw new QuotaRouterError('CONFIG', `${path}.timezone "${timezone}" is not a valid IANA timezone`)
    }
  }
  return {
    ...(days === undefined ? {} : { days }),
    start,
    end,
    ...(timezone === undefined ? {} : { timezone }),
  }
}

function resolveSchedule(raw: SourceScheduleConfig | undefined, path: string): SourceScheduleConfig | undefined {
  if (raw === undefined) return undefined
  let preset: SchedulePreset | undefined
  if (raw.preset !== undefined) {
    const normalized = raw.preset.trim() as SchedulePreset
    if (!SCHEDULE_PRESETS.includes(normalized)) {
      throw new QuotaRouterError('CONFIG', `${path}.preset must be one of ${SCHEDULE_PRESETS.join(', ')}`)
    }
    preset = normalized
  }
  let action: ScheduleAction | undefined
  if (raw.action !== undefined) {
    const normalized = raw.action.trim() as ScheduleAction
    if (!SCHEDULE_ACTIONS.includes(normalized)) {
      throw new QuotaRouterError('CONFIG', `${path}.action must be one of ${SCHEDULE_ACTIONS.join(', ')}`)
    }
    action = normalized
  }
  if (raw.peakPriority !== undefined && (typeof raw.peakPriority !== 'number' || !Number.isFinite(raw.peakPriority))) {
    throw new QuotaRouterError('CONFIG', `${path}.peakPriority must be a finite number`)
  }
  const windows = raw.windows?.map((win, index) => resolveScheduleWindow(win, `${path}.windows[${index}]`))
  const holidays = validateDateList(raw.holidays, `${path}.holidays`)
  const workdays = validateDateList(raw.workdays, `${path}.workdays`)
  return {
    ...(preset === undefined ? {} : { preset }),
    ...(windows === undefined ? {} : { windows }),
    ...(action === undefined ? {} : { action }),
    ...(raw.peakPriority === undefined ? {} : { peakPriority: raw.peakPriority }),
    ...(holidays === undefined ? {} : { holidays }),
    ...(workdays === undefined ? {} : { workdays }),
  }
}

function source(raw: SourceConfig, index: number, ids: Set<string>, allowPaidFallback: boolean): ResolvedSource {
  const path = `sources[${index}]`
  const id = text(raw.id, `${path}.id`)
  if (ids.has(id)) throw new QuotaRouterError('CONFIG', `duplicate source id "${id}"`)
  ids.add(id)
  if (!Number.isSafeInteger(raw.priority) || raw.priority < 1) {
    throw new QuotaRouterError('CONFIG', `${path}.priority must be a positive integer`)
  }
  const provider = text(raw.provider, `${path}.provider`)
  const tierValue = tier(raw.tier, `${path}.tier`)
  const enabled = raw.enabled !== false
  const autoEligible = enabled && raw.autoEligible !== false && tierValue !== 'manual' && tierValue !== 'emergency' && (tierValue !== 'paid' || allowPaidFallback)
  const schedule = resolveSchedule(raw.schedule, `${path}.schedule`)
  let sessionPinHeader: string | undefined
  if (raw.sessionPinHeader === undefined) {
    sessionPinHeader = provider === 'free-best-router' ? 'x-free-router-session' : undefined
  } else {
    const trimmed = raw.sessionPinHeader.trim()
    if (trimmed.length > 0) {
      if (!HEADER_NAME_RE.test(trimmed)) {
        throw new QuotaRouterError('CONFIG', `${path}.sessionPinHeader must match /^[A-Za-z0-9-]+$/`)
      }
      sessionPinHeader = trimmed.toLowerCase()
    }
  }
  return {
    id,
    provider,
    name: raw.name?.trim() || id,
    tier: tierValue,
    priority: raw.priority,
    enabled,
    autoEligible,
    ...(schedule === undefined ? {} : { schedule }),
    ...(sessionPinHeader === undefined ? {} : { sessionPinHeader }),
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
  const escalateTo = optionalText(raw.escalateTo)
  if (raw.escalateAfterFailures !== undefined) {
    if (typeof raw.escalateAfterFailures !== 'number' || !Number.isSafeInteger(raw.escalateAfterFailures) || raw.escalateAfterFailures < 1) {
      throw new QuotaRouterError('CONFIG', `${path}.escalateAfterFailures must be a positive integer`)
    }
  }
  const escalateAfterFailures = escalateTo !== undefined ? (raw.escalateAfterFailures ?? 2) : raw.escalateAfterFailures
  const escalateKeywords = raw.escalateKeywords === undefined
    ? undefined
    : raw.escalateKeywords.map((value) => value.trim()).filter(Boolean)
  return {
    id,
    enabled: raw.enabled !== false,
    keywords,
    ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
    ...(raw.sticky === undefined ? {} : { sticky: raw.sticky }),
    ...(escalateTo === undefined ? {} : { escalateTo }),
    ...(escalateAfterFailures === undefined ? {} : { escalateAfterFailures }),
    ...(escalateKeywords === undefined ? {} : { escalateKeywords }),
    candidates: [],
  }
}

function unwrapVolatile<T>(value: T): T {
  if (
    typeof value === 'object'
    && value !== null
    && typeof (value as { get?: unknown }).get === 'function'
    && Object.getOwnPropertySymbols(value).some((s) => s.description === 'cosmokit.volatile.write')
  ) {
    return (value as unknown as { get: () => unknown }).get() as T
  }
  return value
}

function unwrapConfig(raw: QuotaRouterConfig = {}): QuotaRouterConfig {
  const unwrapped = unwrapVolatile(raw) ?? {}
  if (typeof unwrapped !== 'object' || unwrapped === null) return {}
  const out: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(unwrapped)) {
    out[key] = unwrapVolatile(val)
  }
  return out as QuotaRouterConfig
}

export function resolveConfig(raw: QuotaRouterConfig = {}): ResolvedQuotaRouterConfig {
  raw = unwrapConfig(raw)
  const threshold = raw.transientFailureThreshold ?? 2
  const cooldownMs = raw.cooldownMs ?? 60_000
  const stableCooldownMs = raw.stableCooldownMs ?? 900_000
  const ledgerLimit = raw.ledgerLimit ?? 200
  if (!Number.isSafeInteger(threshold) || threshold < 1) throw new QuotaRouterError('CONFIG', 'transientFailureThreshold must be a positive integer')
  if (!Number.isFinite(cooldownMs) || cooldownMs < 1) throw new QuotaRouterError('CONFIG', 'cooldownMs must be positive')
  if (!Number.isFinite(stableCooldownMs) || stableCooldownMs < 0) throw new QuotaRouterError('CONFIG', 'stableCooldownMs must be a non-negative finite number')
  if (!Number.isSafeInteger(ledgerLimit) || ledgerLimit < 1) throw new QuotaRouterError('CONFIG', 'ledgerLimit must be a positive integer')

  const dailyTokenBudget: Record<string, number> = {}
  for (const [rawKey, value] of Object.entries(raw.dailyTokenBudget ?? {})) {
    const key = rawKey.trim()
    if (key.length === 0) {
      throw new QuotaRouterError('CONFIG', 'dailyTokenBudget keys must not be empty')
    }
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
      throw new QuotaRouterError('CONFIG', `dailyTokenBudget[${key}] must be a non-negative integer`)
    }
    dailyTokenBudget[key] = value
  }

  const budgetAction = (raw.budgetAction ?? 'block').trim() as BudgetAction
  if (!BUDGET_ACTIONS.includes(budgetAction)) {
    throw new QuotaRouterError('CONFIG', `budgetAction must be one of ${BUDGET_ACTIONS.join(', ')}`)
  }

  const budgetTimezone = (raw.budgetTimezone ?? 'UTC').trim()
  if (budgetTimezone.length === 0) {
    throw new QuotaRouterError('CONFIG', 'budgetTimezone must not be empty')
  }
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: budgetTimezone })
  } catch {
    throw new QuotaRouterError('CONFIG', `budgetTimezone "${budgetTimezone}" is not a valid IANA timezone`)
  }

  let persistence: PersistenceConfig | undefined
  if (raw.persistence !== undefined) {
    const persistencePath = optionalText(raw.persistence.path)
    persistence = persistencePath === undefined ? {} : { path: persistencePath }
  }

  const allowPaidFallback = raw.allowPaidFallback === true
  const sourceIds = new Set<string>()
  const sources = (raw.sources ?? []).map((value, index) => source(value, index, sourceIds, allowPaidFallback))
  const sourceById = new Map(sources.map((value) => [value.id, value]))

  const profileIds = new Set<string>()
  const rawProfiles = raw.profiles ?? []
  const profiles = rawProfiles.map((value, index) => profile(value, index, profileIds))
  const profileById = new Map(profiles.map((value) => [value.id, value]))

  for (const [profileIndex, resolved] of profiles.entries()) {
    if (resolved.escalateTo !== undefined) {
      if (resolved.escalateTo === resolved.id) {
        throw new QuotaRouterError('CONFIG', `profiles[${profileIndex}].escalateTo cannot reference itself ("${resolved.id}")`)
      }
      if (!profileIds.has(resolved.escalateTo)) {
        throw new QuotaRouterError('CONFIG', `profiles[${profileIndex}].escalateTo references an unknown profile "${resolved.escalateTo}"`)
      }
      const visited = new Set<string>([resolved.id])
      let current = profileById.get(resolved.escalateTo)
      while (current !== undefined) {
        if (visited.has(current.id)) {
          throw new QuotaRouterError('CONFIG', `profiles[${profileIndex}].escalateTo forms a cycle involving "${current.id}"`)
        }
        visited.add(current.id)
        current = current.escalateTo === undefined ? undefined : profileById.get(current.escalateTo)
      }
    }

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
        priority: source.priority,
        autoEligible: source.autoEligible,
        ...(source.schedule === undefined ? {} : { schedule: source.schedule }),
        ...(source.sessionPinHeader === undefined ? {} : { sessionPinHeader: source.sessionPinHeader }),
      }
    })
    resolved.candidates = candidates
  }

  return {
    enabled: raw.enabled !== false,
    matchCase: raw.matchCase === true,
    transientFailureThreshold: threshold,
    cooldownMs,
    stableCooldownMs,
    ledgerLimit,
    allowPaidFallback,
    sessionCacheAffinity: raw.sessionCacheAffinity === true,
    dailyTokenBudget,
    budgetAction,
    budgetTimezone,
    ...(persistence === undefined ? {} : { persistence }),
    notifyOnSwitch: raw.notifyOnSwitch === true,
    sources,
    profiles,
  }
}
