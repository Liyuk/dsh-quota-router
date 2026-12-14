import { Context } from '@deepseek-ai/cordis'
import { AgentRegistry } from '@deepseek-ai/dsh-agent'
import { AgentLoop } from '@deepseek-ai/dsh-agent-loop'
import { LlmAdapter, LlmError, LlmRuntime, createUserMessage, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { SessionId, SessionLogOffset, type SessionHeader } from '@deepseek-ai/dsh-session'
import { ArraySessionData, SessionDataService } from '@deepseek-ai/dsh-session-data'
import { SessionStore } from '@deepseek-ai/dsh-session-store'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { ToolRuntime } from '@deepseek-ai/dsh-tools'
import { afterEach, describe, expect, it } from 'vitest'
import { apply } from '../src/index.ts'

const enabled = process.env.RUN_DSH_LOOP_ACCEPTANCE === '1'
const contexts: Context[] = []

afterEach(async () => { await Promise.all(contexts.splice(0).map((ctx) => ctx.fiber.dispose())) })

class MemorySessionData extends SessionDataService {
  private readonly store = new Map<string, ArraySessionData>()
  protected override createData(header: SessionHeader): Promise<ArraySessionData> {
    const data = new ArraySessionData({ header, inheritedEventCount: SessionLogOffset(0), events: [] } as any, this)
    this.store.set(String(header.id), data)
    return Promise.resolve(data)
  }
  override open(id: SessionId): Promise<any> {
    const data = this.store.get(String(id))
    if (data === undefined) return Promise.reject(new Error(`session ${String(id)} not found`))
    return Promise.resolve(data)
  }
}

class FakeAdapter extends LlmAdapter {
  readonly calls: Array<{ provider: string; model: string }> = []
  constructor(private readonly shouldFail: boolean) { super() }
  override providerInfo(provider: string): { id: string; name: string } { return { id: provider, name: provider } }
  override resolveModel(provider: string, model: string) { return Promise.resolve({ provider, id: model, name: model, inputModalities: ['text'] as const, context: { contextWindow: 16_384 } }) }
  override async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.calls.push({ provider: options.provider, model: options.model })
    if (this.shouldFail) throw new LlmError('controlled quota', 'QUOTA', { status: 429 })
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: 'fallback ok' }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'fallback ok' } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

async function run(profile: 'coding' | 'hard-coding'): Promise<{ primary: FakeAdapter; luna: FakeAdapter; terra: FakeAdapter; events: any[] }> {
  const ctx = new Context()
  contexts.push(ctx)
  ctx.provide('settings')
  ctx.set('settings', { writable: true, describe: () => [], configure: () => () => {} } as any)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(MemorySessionData)
  ctx.provide('sessionProjections', {
    register: async (def: any) => {
      const states = new WeakMap<object, any>()
      const read = (session: any) => {
        if (!states.has(session)) {
          let state = def.init()
          for (const event of session.events ?? []) state = def.apply(state, event)
          states.set(session, state)
        }
        return states.get(session)
      }
      const off = ctx.on('session/event', (session: any, event: any) => {
        states.set(session, def.apply(read(session), event))
      })
      return {
        stateOf: (session: any) => read(session),
        readerFor: (session: any) => () => read(session),
        dispose: off,
      }
    },
  }, undefined as any)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(SystemPrompt, { includeHarnessIdentity: false, includeRuntimeContext: false, persona: '' })
  await ctx.plugin(ToolRuntime)
  ctx.tools.setRoot({ include: () => () => {}, get: () => undefined, getAll: () => [] } as any)
  const llm = ctx.llm
  const primary = new FakeAdapter(true)
  const luna = new FakeAdapter(false)
  const terra = new FakeAdapter(false)
  llm.registerAdapter(['fake-primary'], primary)
  llm.registerAdapter(['fake-luna'], luna)
  llm.registerAdapter(['fake-terra'], terra)
  let dispose = () => {}
  await ctx.plugin({
    name: '@liyuk/dsh-quota-router',
    inject: ['settings', 'llm', 'agents', 'tools'],
    apply: (pluginCtx, cfg) => {
      dispose = apply(pluginCtx, cfg)
      return dispose
    },
  }, {
    sources: [
      { id: 'primary', provider: 'fake-primary', tier: 'subscription', priority: 1 },
      { id: 'luna', provider: 'fake-luna', tier: 'unlimited', priority: 2 },
      { id: 'terra', provider: 'fake-terra', tier: 'unlimited', priority: 3 },
      { id: 'paid', provider: 'fake-paid', tier: 'paid', priority: 4, autoEligible: true },
    ],
    profiles: [
      { id: 'hard-coding', keywords: ['deadlock'], modelBySource: { primary: 'mimo', terra: 'terra', paid: 'paid' } },
      { id: 'coding', keywords: ['bug'], modelBySource: { primary: 'mimo', luna: 'luna', paid: 'paid' } },
    ],
  })
  await ctx.plugin(AgentLoop, { maxParallelToolCalls: 4 })
  await new Promise((resolve) => setTimeout(resolve, 20))
  const handle = await ctx.agents.create({
    sessionId: SessionId(`accept-${profile}`),
    agentOptions: { provider: 'fake-primary', model: 'mimo' },
  })
  handle.agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: profile === 'coding' ? 'fix bug' : 'diagnose deadlock' }] }))
  await handle.agent.whenIdle()
  handle.agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: profile === 'coding' ? 'retry bug' : 'retry deadlock' }] }))
  await handle.agent.whenIdle()
  const events = [...await handle.agent.session.readEvents()]
  dispose()
  return { primary, luna, terra, events }
}

describe.skipIf(!enabled)('real AgentLoop fallback acceptance', () => {
  it('retries a controlled QUOTA within AgentLoop and preserves profile-specific fallback', async () => {
    const coding = await run('coding')
    expect(coding.primary.calls).toEqual([{ provider: 'fake-primary', model: 'mimo' }])
    expect(coding.luna.calls).toEqual([{ provider: 'fake-luna', model: 'luna' }])
    expect(coding.terra.calls).toEqual([])
    expect(coding.events.some((event) => event.type === 'request/header' && event.data.header.config.provider === 'fake-luna')).toBe(true)
    expect(coding.events.some((event) => event.type === 'assistant/message' && event.data.message.content.some((block: any) => block.text === 'fallback ok'))).toBe(true)

    const hard = await run('hard-coding')
    expect(hard.primary.calls).toEqual([{ provider: 'fake-primary', model: 'mimo' }])
    expect(hard.luna.calls).toEqual([])
    expect(hard.terra.calls).toEqual([{ provider: 'fake-terra', model: 'terra' }])
    expect(hard.events.some((event) => event.type === 'request/header' && event.data.header.config.provider === 'fake-terra')).toBe(true)
  })
})
