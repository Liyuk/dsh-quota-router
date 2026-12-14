import { Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { Config, resolveConfig } from '../src/config.ts'
import type { QuotaRouterConfig } from '../src/types.ts'
import { QuotaRouterWebBackend } from '../src/web.ts'

function request(method: string, body?: string, headers: Record<string, string> = {}, url = '/'): any {
  const stream = Readable.from(body === undefined ? [] : [body]) as any
  stream.method = method
  stream.headers = headers
  stream.socket = { remoteAddress: '127.0.0.1' }
  stream.url = url
  return stream
}

function response(): { value: any; status?: number; headers: Record<string, string>; res: any } {
  let body = ''
  const headers: Record<string, string> = {}
  const result = { get value() { return body === '' ? undefined : JSON.parse(body) }, headers, res: undefined as any } as { value: any; status?: number; headers: Record<string, string>; res: any }
  result.res = {
    setHeader: (name: string, value: string) => { headers[name] = value },
    writeHead: (status: number) => { result.status = status },
    end: (value?: Buffer) => { body = value?.toString() ?? '' },
  }
  return result
}

function createContext() {
  const config = { enabled: true, sources: [], profiles: [] }
  const descriptor: any = { ns: 'quota-router', value: config, user: config, revision: 3 }
  return {
    settings: {
      writable: true,
      describe: () => [descriptor],
      replace: async (_ns: unknown, value: object, revision: number) => {
        if (revision !== descriptor.revision) throw new Error('unexpected revision')
        descriptor.value = value
        descriptor.user = value
        descriptor.revision += 1
      },
    },
    descriptor,
  }
}

const emptySummary = { turns: 0, selected: 0, retries: 0, fallbacks: 0, cooldowns: 0, completed: 0, failed: 0 }

describe('quota-router web settings backend', () => {
  it('serves a no-store snapshot with security headers', async () => {
    const context = createContext()
    const backend = new QuotaRouterWebBackend(context as any)
    const output = response()
    await backend.handle(request('GET'), output.res)
    expect(output.status).toBe(200)
    expect(output.value).toMatchObject({ ok: true, value: { namespace: 'quota-router', revision: 3, writable: true } })
    expect(output.headers['Cache-Control']).toBe('no-store')
    expect(output.headers['X-Content-Type-Options']).toBe('nosniff')
    expect(output.headers['Content-Security-Policy']).toContain("default-src 'none'")
  })

  it('rejects cross-origin and non-JSON writes before touching settings', async () => {
    const context = createContext()
    const backend = new QuotaRouterWebBackend(context as any)
    const cross = response()
    await backend.handle(request('POST', '{}', { origin: 'https://evil.example', host: 'localhost', 'content-type': 'application/json' }), cross.res)
    expect(cross.status).toBe(403)
    const invalid = response()
    await backend.handle(request('POST', '{}', { 'content-type': 'text/plain' }), invalid.res)
    expect(invalid.status).toBe(400)
    expect(context.descriptor.revision).toBe(3)
  })

  it('serves a session-filtered receipt snapshot and rejects unsafe reads', async () => {
    const context = createContext()
    const backend = new QuotaRouterWebBackend(context as any, (sessionId) => ({ sessionId, receipts: sessionId === 'session-a' ? [{ eventId: 'a', eventType: 'selected', policyVersion: 'p1', occurredAt: '2026-08-21T08:00:00.000Z' }] : [], turns: [], summary: emptySummary, usageByTier: {}, completeness: 'complete-in-process', droppedReceipts: 0, deduplicated: 0, conflicts: 0 }))
    const missing = response()
    await backend.handleReceipts(request('GET'), missing.res)
    expect(missing.status).toBe(400)
    const valid = response()
    await backend.handleReceipts(request('GET', undefined, {}, '/_dsh/quota-router/receipts?sessionId=session-a'), valid.res)
    expect(valid.status).toBe(200)
    expect(valid.value.value.sessionId).toBe('session-a')
    expect(valid.value.value.receipts).toHaveLength(1)
    expect(valid.headers['Cache-Control']).toBe('no-store')
    const cross = response()
    await backend.handleReceipts(request('GET', undefined, { host: 'localhost', origin: 'https://evil.example', 'sec-fetch-site': 'same-origin' }, '/_dsh/quota-router/receipts?sessionId=session-a'), cross.res)
    expect(cross.status).toBe(403)
  })

  it('saves a valid revision and returns the incremented snapshot', async () => {
    const context = createContext()
    const backend = new QuotaRouterWebBackend(context as any)
    const output = response()
    await backend.handle(request('POST', JSON.stringify({ action: 'save', expectedRevision: 3, value: { enabled: false, sources: [], profiles: [] } }), { 'content-type': 'application/json' }), output.res)
    expect(output.status).toBe(200)
    expect(output.value).toMatchObject({ ok: true, value: { revision: 4, value: { enabled: false } } })
  })

  it('marks all top-level Config fields as volatile so dsh-settings describes quota-router', () => {
    const dict = (Config as any).dict as Record<string, any>
    expect(Object.keys(dict).length).toBeGreaterThan(0)
    expect(Object.values(dict).every((s: any) => s.meta?.volatile === true)).toBe(true)
  })

  it('unwraps schemastery volatile cells when resolving Config({})', () => {
    const resolved = resolveConfig(Config({} as QuotaRouterConfig))
    expect(resolved).toMatchObject({
      enabled: true,
      matchCase: false,
      transientFailureThreshold: 2,
      cooldownMs: 60_000,
      ledgerLimit: 200,
      allowPaidFallback: false,
      sessionCacheAffinity: false,
      dailyTokenBudget: {},
      budgetAction: 'block',
      budgetTimezone: 'UTC',
      notifyOnSwitch: false,
      sources: [],
      profiles: [],
    })
  })
})
