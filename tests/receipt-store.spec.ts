import { describe, expect, it, vi } from 'vitest'
import { createSessionReceiptStore } from '../src/client/receipt-store'

const snapshot = (sessionId: string) => ({ sessionId, receipts: [], turns: [], summary: { turns: 0, selected: 0, retries: 0, fallbacks: 0, cooldowns: 0, completed: 0, failed: 0 }, usageByTier: {}, completeness: 'complete-in-process' as const, droppedReceipts: 0, deduplicated: 0, conflicts: 0 })

describe('session receipt client store', () => {
  it('loads, notifies, and disposes its polling loop', async () => {
    const fetcher = vi.fn(async (sessionId: string) => snapshot(sessionId))
    const store = createSessionReceiptStore('session-a', fetcher, 0)
    const listener = vi.fn()
    store.subscribe(listener)
    await store.refresh()
    expect(store.getSnapshot()).toMatchObject({ status: 'ready', snapshot: { sessionId: 'session-a' } })
    expect(listener).toHaveBeenCalled()
    store.dispose()
    await store.refresh()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('does not let a stale request overwrite the current store state', async () => {
    let release!: (value: ReturnType<typeof snapshot>) => void
    const pending = new Promise<ReturnType<typeof snapshot>>((resolve) => { release = resolve })
    const store = createSessionReceiptStore('session-a', async () => pending, 0)
    const started = store.refresh()
    store.dispose()
    release(snapshot('session-a'))
    await started
    expect(store.getSnapshot().status).toBe('loading')
  })

  it('retains the last snapshot when a refresh fails', async () => {
    let fail = false
    const store = createSessionReceiptStore('session-a', async (sessionId) => { if (fail) throw new Error('offline'); return snapshot(sessionId) }, 0)
    await store.refresh()
    fail = true
    await store.refresh()
    expect(store.getSnapshot()).toMatchObject({ status: 'error', snapshot: { sessionId: 'session-a' }, error: 'offline' })
  })
})
