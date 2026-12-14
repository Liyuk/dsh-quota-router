import { useEffect, useState, useSyncExternalStore, type JSX } from 'react'
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { createSessionReceiptStore, type ReceiptViewState, type SessionReceiptStore } from './receipt-store'

type RouteReceiptViewProps = ConvViewProps & { store?: SessionReceiptStore }

function statusLabel(state: ReceiptViewState): string {
  if (state.status === 'loading') return 'Loading route receipt…'
  if (state.status === 'error') return 'Route receipt unavailable'
  return state.snapshot.completeness === 'truncated' ? 'Partial in-process receipt' : 'Session route receipt'
}

function RouteReceiptView({ sessionId, store: injected }: RouteReceiptViewProps): JSX.Element {
  const [localStore] = useState(() => injected === undefined ? createSessionReceiptStore(String(sessionId)) : undefined)
  const store = injected ?? localStore!
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  useEffect(() => {
    void store.refresh()
    return () => { if (injected === undefined) store.dispose() }
  }, [injected, store])

  const snapshot = state.snapshot
  return <main aria-label="Route Receipt" style={{ maxWidth: 980, margin: '0 auto', padding: 24, colorScheme: 'light dark', color: 'var(--dsh-fg, light-dark(#102a3a, #f1f5f9))', fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start', borderBottom: '2px solid currentColor', paddingBottom: 18 }}>
      <div><p style={{ margin: 0, fontFamily: 'ui-monospace, monospace', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', opacity: .65 }}>DSH ROUTE RECEIPT</p><h1 style={{ margin: '6px 0', fontFamily: 'Georgia, serif', fontSize: 32 }}>Session resources</h1><p style={{ margin: 0, opacity: .7 }}>Session <code>{String(sessionId)}</code></p></div>
      <div role="status" style={{ padding: '8px 10px', border: '1px solid currentColor', fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>{statusLabel(state)}</div>
    </header>
    {state.status === 'loading' && snapshot === undefined && <p role="status">Loading receipts from this DSH session…</p>}
    {state.status === 'error' && <p role="alert" style={{ padding: 12, background: 'light-dark(rgba(220, 100, 40, .12), rgba(239, 68, 68, .18))' }}>{state.error}</p>}
    {snapshot !== undefined && <>
      <section aria-label="Receipt summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 1, margin: '24px 0', background: 'currentColor' }}>
        {Object.entries({ turns: snapshot.summary.turns, selected: snapshot.summary.selected, retries: snapshot.summary.retries, fallbacks: snapshot.summary.fallbacks, completed: snapshot.summary.completed, failed: snapshot.summary.failed }).map(([label, value]) => <div key={label} style={{ padding: 14, background: 'var(--dsh-panel, light-dark(#fff, #232324))' }}><strong style={{ display: 'block', fontSize: 22, fontVariantNumeric: 'tabular-nums' }}>{value}</strong><span style={{ fontSize: 11, textTransform: 'uppercase', opacity: .65 }}>{label}</span></div>)}
      </section>
      {Object.keys(snapshot.usageByTier).length > 0 && <section aria-label="Usage by source tier" style={{ margin: '0 0 20px' }}><h2 style={{ fontSize: 18 }}>Resource usage</h2><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 8 }}>{Object.entries(snapshot.usageByTier).map(([tier, usage]) => <div key={tier} style={{ border: '1px solid var(--dsh-border, light-dark(#b9ced5, rgba(255,255,255,0.16)))', padding: 12 }}><strong>{tier}</strong><p style={{ margin: '4px 0 0', fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>in {usage.inputTokens} · out {usage.outputTokens} · cache {usage.cacheReadTokens + usage.cacheWriteTokens} · reasoning {usage.reasoningTokens}</p></div>)}</div></section>}
      {snapshot.completeness !== 'complete-in-process' && <p role="note" style={{ padding: 12, border: '1px solid light-dark(#b97712, rgba(251, 191, 36, 0.4))', background: 'light-dark(rgba(190, 130, 20, .12), rgba(245, 158, 11, .18))' }}>This receipt is {snapshot.completeness}; retained events: {snapshot.receipts.length}. It is not a durable billing record.</p>}
      {snapshot.turns.length === 0 ? <p role="status">No routing events recorded for this session yet.</p> : <section aria-label="Route timeline" style={{ display: 'grid', gap: 12 }}>{snapshot.turns.map((turn) => <article key={turn.turnId} style={{ border: '1px solid var(--dsh-border, light-dark(#b9ced5, rgba(255,255,255,0.16)))', padding: 16, background: 'var(--dsh-panel, light-dark(#fff, #232324))' }}><header style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><strong>Turn {turn.turnId}{turn.profileId === undefined ? '' : ` · ${turn.profileId}`}</strong><span>{turn.status}</span></header><p style={{ margin: '6px 0', opacity: .75 }}>{turn.firstRoute ?? 'Unknown'}{turn.finalRoute === undefined || turn.finalRoute === turn.firstRoute ? '' : ` → ${turn.finalRoute}`}</p><ol style={{ margin: '10px 0 0', paddingLeft: 22 }}>{turn.events.map((event) => <li key={event.eventId}><code>{event.eventType}</code> <small>{event.occurredAt}</small>{event.failureCode === undefined ? '' : ` · ${event.failureCode}`}</li>)}</ol></article>)}</section>}
    </>}
  </main>
}

export { RouteReceiptView }
