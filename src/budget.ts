import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { BudgetAction, ResolvedCandidate } from './types.ts'

export interface BudgetTrackerOptions {
  limits?: Record<string, number>
  action?: BudgetAction
  timezone?: string
  persistencePath?: string | undefined
  onError?: ((error: unknown) => void) | undefined
}

export interface BudgetCheckResult {
  exceeded: boolean
  key?: string
  used?: number
  limit?: number
}

export interface BudgetSnapshot {
  day: string
  timezone: string
  action: BudgetAction
  bySource: Record<string, number>
  byTier: Record<string, number>
  limits: Record<string, number>
}

interface PersistedBudgetRecord {
  day: string
  sourceId: string
  tier: string
  tokens: number
  at: number
}

export class BudgetTracker {
  private readonly limits: Record<string, number>
  private readonly action: BudgetAction
  private readonly timezone: string
  private readonly persistencePath: string | undefined
  private readonly onError: ((error: unknown) => void) | undefined
  private readonly formatter: Intl.DateTimeFormat
  private readonly bySource = new Map<string, Map<string, number>>()
  private readonly byTier = new Map<string, Map<string, number>>()
  private dirEnsured = false
  private writeQueue: Promise<void> = Promise.resolve()

  constructor(options: BudgetTrackerOptions = {}) {
    this.limits = { ...(options.limits ?? {}) }
    this.action = options.action ?? 'block'
    this.timezone = options.timezone ?? 'UTC'
    this.persistencePath = options.persistencePath
    this.onError = options.onError
    this.formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: this.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
  }

  private dayKey(nowMs: number): string {
    const parts = this.formatter.formatToParts(new Date(nowMs))
    let year = ''
    let month = ''
    let day = ''
    for (const part of parts) {
      switch (part.type) {
        case 'year':
          year = part.value
          break
        case 'month':
          month = part.value
          break
        case 'day':
          day = part.value
          break
      }
    }
    return `${year}-${month}-${day}`
  }

  private addToDay(day: string, sourceId: string, tier: string, tokens: number): void {
    let sourceMap = this.bySource.get(day)
    if (sourceMap === undefined) {
      sourceMap = new Map<string, number>()
      this.bySource.set(day, sourceMap)
    }
    sourceMap.set(sourceId, (sourceMap.get(sourceId) ?? 0) + tokens)

    let tierMap = this.byTier.get(day)
    if (tierMap === undefined) {
      tierMap = new Map<string, number>()
      this.byTier.set(day, tierMap)
    }
    tierMap.set(tier, (tierMap.get(tier) ?? 0) + tokens)

    if (this.bySource.size > 7) {
      for (const existingDay of this.bySource.keys()) {
        if (existingDay < day) {
          this.bySource.delete(existingDay)
          this.byTier.delete(existingDay)
        }
      }
    }
  }

  record(sourceId: string, tier: string, tokens: number, now: number = Date.now()): void {
    if (!Number.isFinite(tokens) || tokens <= 0) return
    const day = this.dayKey(now)
    this.addToDay(day, sourceId, tier, tokens)

    if (this.persistencePath !== undefined) {
      const entry: PersistedBudgetRecord = { day, sourceId, tier, tokens, at: now }
      const line = `${JSON.stringify(entry)}\n`
      const targetPath = this.persistencePath
      this.writeQueue = this.writeQueue
        .then(async () => {
          if (!this.dirEnsured) {
            await mkdir(dirname(targetPath), { recursive: true })
            this.dirEnsured = true
          }
          await appendFile(targetPath, line, 'utf8')
        })
        .catch((error: unknown) => {
          this.onError?.(error)
        })
    }
  }

  check(candidate: Pick<ResolvedCandidate, 'sourceId' | 'sourceTier'>, now: number = Date.now()): BudgetCheckResult {
    const day = this.dayKey(now)
    const sourceLimit = this.limits[candidate.sourceId]
    if (sourceLimit !== undefined) {
      const sourceUsed = this.bySource.get(day)?.get(candidate.sourceId) ?? 0
      if (sourceUsed >= sourceLimit) {
        return {
          exceeded: true,
          key: candidate.sourceId,
          used: sourceUsed,
          limit: sourceLimit,
        }
      }
    }

    const tierLimit = this.limits[candidate.sourceTier]
    if (tierLimit !== undefined) {
      const tierUsed = this.byTier.get(day)?.get(candidate.sourceTier) ?? 0
      if (tierUsed >= tierLimit) {
        return {
          exceeded: true,
          key: candidate.sourceTier,
          used: tierUsed,
          limit: tierLimit,
        }
      }
    }

    return { exceeded: false }
  }

  snapshot(now: number = Date.now()): BudgetSnapshot {
    const day = this.dayKey(now)
    return {
      day,
      timezone: this.timezone,
      action: this.action,
      bySource: Object.fromEntries(this.bySource.get(day) ?? []),
      byTier: Object.fromEntries(this.byTier.get(day) ?? []),
      limits: { ...this.limits },
    }
  }

  async hydrate(now: number = Date.now()): Promise<void> {
    if (this.persistencePath === undefined) return
    let content: string
    try {
      content = await readFile(this.persistencePath, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') return
      this.onError?.(error)
      return
    }
    const today = this.dayKey(now)
    for (const line of content.split('\n')) {
      const trimmed = line.trim()
      if (trimmed.length === 0) continue
      try {
        const parsed = JSON.parse(trimmed) as Partial<PersistedBudgetRecord> | null
        if (
          parsed !== null &&
          typeof parsed === 'object' &&
          parsed.day === today &&
          typeof parsed.sourceId === 'string' &&
          typeof parsed.tier === 'string' &&
          typeof parsed.tokens === 'number' &&
          Number.isFinite(parsed.tokens) &&
          parsed.tokens > 0
        ) {
          this.addToDay(today, parsed.sourceId, parsed.tier, parsed.tokens)
        }
      } catch {
        // Ignore malformed JSONL lines gracefully.
      }
    }
  }

  async flush(): Promise<void> {
    await this.writeQueue
  }
}
