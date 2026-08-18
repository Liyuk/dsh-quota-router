import { describe, expect, it } from 'vitest'
import { apply } from '../src/index.ts'

type Handler = (...args: any[]) => any

function createHarness(config: object) {
  const handlers = new Map<string, Handler>()
  let tool: any
  let registeredNs: any
  const ctx: any = {
    settings: {
      register: (n: any, _schema: any, options: any) => {
        registeredNs = n
        // The harness's `config` argument stands in for the persisted user
        // settings section; ignore opts.base (DSH merges defaults internally).
        ctx._user = config
        return { watch: (listener: () => void) => { void listener; return () => {} } }
      },
      describe: () => [{ ns: registeredNs, user: ctx._user }],
    },
    llm: {
      listProviders: () => [{ id: 'opencode' }, { id: 'opencode-go' }, { id: 'token-share' }, { id: 'starchasing' }],
      resolveModelInfo: async (p: string, m: string) => { if (!p || !m) throw new Error('missing'); return {} },
      resolveCallConfig: async (value: any) => value,
    },
    logger: { info: () => {}, warn: () => {} },
    on: (event: string, handler: Handler) => { handlers.set(event, handler); return () => handlers.delete(event) },
    tools: { register: (value: any) => { tool = value; return () => { tool = undefined } } },
  }
  let requestConfig: any
  const agent: any = {
    id: 'agent-1', ctx,
    session: {
      id: 'session-1',
      header: { origin: 'main' },
      requestHeader: () => requestConfig === undefined ? undefined : { config: requestConfig },
      append: (_type: string, payload: any) => { requestConfig = payload.header.config },
    },
  }
  return { ctx, handlers, agent, get requestConfig() { return requestConfig }, get tool() { return tool } }
}

async function flushed(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 20))
}

describe('DSH event integration', () => {
  it('writes a validated initial source, records task identity, and retries across the source chain', async () => {
    const harness = createHarness({
      sources: [
        { id: 'opencode-go', provider: 'opencode-go', tier: 'subscription', priority: 1 },
        { id: 'token-share', provider: 'token-share', tier: 'unlimited', priority: 2 },
        { id: 'starchasing', provider: 'starchasing', tier: 'paid', priority: 3, autoEligible: false },
      ],
      profiles: [
        {
          id: 'hard-coding', keywords: ['deadlock'], modelBySource: {
            'opencode-go': 'mimo-v2.5',
            'token-share': 'gpt-5.6-terra',
            'starchasing': 'gpt-5.6-terra',
          },
        },
        {
          id: 'coding', keywords: ['bug'], modelBySource: {
            'opencode-go': 'mimo-v2.5',
            'token-share': 'gpt-5.6-luna',
            'starchasing': 'gpt-5.6-terra',
          },
        },
      ],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()

    harness.handlers.get('agent/inbox/inserted')!({
      agent: harness.agent,
      message: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Please diagnose this deadlock' }] },
    })
    expect(harness.requestConfig).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })

    const retry = await harness.handlers.get('agent/request-error')!({
      agent: harness.agent, turn: 'turn-1', failure: { code: 'QUOTA' },
    }, () => ({ kind: 'pass' }))
    expect(retry).toEqual({ kind: 'retry' })
    // falls forward to the next source in chain: unlimited → gpt-5.6-terra (hard-coding)
    expect(harness.requestConfig).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-terra' })

    const request = await harness.handlers.get('agent/request')!({ agent: harness.agent, turn: 'turn-1' }, async () => ({ provider: 'wrong', model: 'wrong' }))
    expect(request).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-terra' })
    expect(harness.tool.name).toBe('quota_router_status')
    dispose()
  })

  it('leaves the first transient failure to DSH retry and switches only at the threshold', async () => {
    const harness = createHarness({
      transientFailureThreshold: 2, cooldownMs: 60_000,
      sources: [
        { id: 'opencode-go', provider: 'opencode-go', tier: 'subscription', priority: 1 },
        { id: 'token-share', provider: 'token-share', tier: 'unlimited', priority: 2 },
      ],
      profiles: [{
        id: 'coding', keywords: ['bug'], modelBySource: {
          'opencode-go': 'mimo-v2.5',
          'token-share': 'gpt-5.6-luna',
        },
      }],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()
    harness.handlers.get('agent/inbox/inserted')!({ agent: harness.agent, message: { source: { kind: 'user' }, content: [{ type: 'text', text: 'fix this bug' }] } })
    expect(await harness.handlers.get('agent/request-error')!({ agent: harness.agent, turn: 't', failure: { code: 'TIMEOUT' } }, () => ({ kind: 'pass' }))).toEqual({ kind: 'pass' })
    expect(await harness.handlers.get('agent/request-error')!({ agent: harness.agent, turn: 't', failure: { code: 'TIMEOUT' } }, () => ({ kind: 'pass' }))).toEqual({ kind: 'retry' })
    expect(harness.requestConfig).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-luna' })
    dispose()
  })

  it('attributes assistant usage to the currently selected source tier via session/event', async () => {
    const harness = createHarness({
      sources: [
        { id: 'opencode-go', provider: 'opencode-go', tier: 'subscription', priority: 1 },
        { id: 'token-share', provider: 'token-share', tier: 'unlimited', priority: 2 },
      ],
      profiles: [{
        id: 'coding', keywords: ['bug'], modelBySource: {
          'opencode-go': 'mimo-v2.5',
          'token-share': 'gpt-5.6-luna',
        },
      }],
    })
    const dispose = apply(harness.ctx, {})
    await flushed()
    harness.handlers.get('agent/inbox/inserted')!({ agent: harness.agent, message: { source: { kind: 'user' }, content: [{ type: 'text', text: 'fix this bug' }] } })
    expect(harness.requestConfig).toMatchObject({ provider: 'opencode-go', model: 'mimo-v2.5' })
    harness.handlers.get('session/event')!({ id: 'session-1' }, { type: 'assistant/message', data: { usage: { inputTokens: 10, outputTokens: 4, cacheReadTokens: 1 } } })
    const status = await harness.tool.execute({})
    expect(status.ledger.byTier.subscription).toEqual({ inputTokens: 10, outputTokens: 4, cacheReadTokens: 1, cacheWriteTokens: 0, reasoningTokens: 0 })
    expect(status.cooldowns).toEqual([])
    dispose()
  })
})
