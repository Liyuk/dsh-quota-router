export type RouteReceiptType = 'selected' | 'retried' | 'fallback' | 'cooldown' | 'completed' | 'failed'
export type ReceiptCompleteness = 'complete-in-process' | 'truncated' | 'not-available'

export interface ReceiptUsageTotals {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  reasoningTokens: number
}

export interface ReceiptEvent {
  eventId: string
  eventType: RouteReceiptType
  occurredAt: string
  profileId?: string
  turnId?: string | number
  route?: { provider: string; model: string; reasoningEffort?: string }
  sourceTier?: string
  failureCode?: string
}

export interface ReceiptTurn {
  turnId: string
  profileId?: string
  events: ReceiptEvent[]
  status: 'active' | 'completed' | 'failed' | 'fallback' | 'unknown'
  firstRoute?: string
  finalRoute?: string
}

export interface SessionReceiptSnapshot {
  sessionId: string
  policyVersion?: string
  policyFingerprint?: string
  receipts: ReceiptEvent[]
  turns: ReceiptTurn[]
  summary: { turns: number; selected: number; retries: number; fallbacks: number; cooldowns: number; completed: number; failed: number }
  usageByTier: Record<string, ReceiptUsageTotals>
  completeness: ReceiptCompleteness
  droppedReceipts: number
  deduplicated: number
  conflicts: number
}

export type ReceiptViewState =
  | { status: 'loading'; snapshot?: SessionReceiptSnapshot; error?: string }
  | { status: 'ready'; snapshot: SessionReceiptSnapshot; error?: string }
  | { status: 'error'; snapshot?: SessionReceiptSnapshot; error: string }

export interface SessionReceiptStore {
  getSnapshot(): ReceiptViewState
  refresh(): Promise<void>
  subscribe(listener: () => void): () => void
  dispose(): void
}

type ReceiptFetcher = (sessionId: string) => Promise<SessionReceiptSnapshot>

async function defaultFetcher(sessionId: string): Promise<SessionReceiptSnapshot> {
  const query = new URLSearchParams({ sessionId })
  const response = await fetch(`/_dsh/quota-router/receipts?${query.toString()}`, { headers: { Accept: 'application/json' } })
  const payload = await response.json() as { ok: boolean; value?: SessionReceiptSnapshot; error?: { message?: string } }
  if (!response.ok || !payload.ok || payload.value === undefined) throw new Error(payload.error?.message ?? 'Route receipts are unavailable')
  return payload.value
}

export function createSessionReceiptStore(sessionId: string, fetcher: ReceiptFetcher = defaultFetcher, pollMs = 2_000): SessionReceiptStore {
  let state: ReceiptViewState = { status: 'loading' }
  let generation = 0
  let disposed = false
  let timer: ReturnType<typeof setInterval> | undefined
  const listeners = new Set<() => void>()
  const startPolling = (): void => {
    if (disposed || pollMs <= 0 || timer !== undefined) return
    timer = setInterval(() => { void refresh() }, pollMs)
  }
  const stopPolling = (): void => {
    if (timer === undefined) return
    clearInterval(timer)
    timer = undefined
  }
  const notify = (): void => { for (const listener of listeners) listener() }
  const refresh = async (): Promise<void> => {
    if (disposed) return
    const current = ++generation
    if (state.status !== 'loading') state = { status: 'loading', ...(state.snapshot === undefined ? {} : { snapshot: state.snapshot }) }
    try {
      const snapshot = await fetcher(sessionId)
      if (disposed || current !== generation) return
      state = { status: 'ready', snapshot }
    } catch (error) {
      if (disposed || current !== generation) return
      state = { status: 'error', ...(state.snapshot === undefined ? {} : { snapshot: state.snapshot }), error: error instanceof Error ? error.message : String(error) }
    }
    notify()
  }
  return {
    getSnapshot: () => state,
    refresh,
    subscribe: (listener) => {
      listeners.add(listener)
      if (listeners.size === 1) startPolling()
      return () => { listeners.delete(listener); if (listeners.size === 0) stopPolling() }
    },
    dispose: () => { disposed = true; generation += 1; listeners.clear(); stopPolling() },
  }
}
