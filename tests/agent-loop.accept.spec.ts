import { Context } from '@deepseek-ai/cordis'
import { AgentRegistry } from '@deepseek-ai/dsh-agent'
import { AgentLoop } from '@deepseek-ai/dsh-agent-loop'
import { LlmAdapter, LlmError, LlmRuntime, createUserMessage, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { SessionId, SessionStore } from '@deepseek-ai/dsh-session'
import Settings, { type SettingsNamespace } from '@deepseek-ai/dsh-settings'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { ToolRuntime } from '@deepseek-ai/dsh-tools'
import { afterEach, describe, expect, it } from 'vitest'
import { apply } from '../src/index.ts'

const enabled = process.env.RUN_DSH_LOOP_ACCEPTANCE === '1'
const contexts: Context[] = []

afterEach(async () => { await Promise.all(contexts.splice(0).map((ctx) => ctx.fiber.dispose())) })

class MemorySettings extends Settings {
  readonly writable = true
  protected override load(): Promise<Record<string, unknown>> { return Promise.resolve({}) }
  protected override persist(_namespace: SettingsNamespace, _section: Record<string, unknown>): Promise<void> { return Promise.resolve() }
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
  await ctx.plugin(MemorySettings)
  const llm = new LlmRuntime(ctx)
  new SessionStore(ctx)
  new AgentRegistry(ctx)
  new SystemPrompt(ctx, { includeHarnessIdentity: false, includeRuntimeContext: false, persona: '' })
  new ToolRuntime(ctx, { mode: 'native' })
  const primary = new FakeAdapter(true)
  const luna = new FakeAdapter(false)
  const terra = new FakeAdapter(false)
  llm.registerAdapter(['fake-primary'], primary)
  llm.registerAdapter(['fake-luna'], luna)
  llm.registerAdapter(['fake-terra'], terra)
  const dispose = apply(ctx, {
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
  const loop = new AgentLoop(ctx, { agents: [] })
  const agent = loop.create(SessionId(`accept-${profile}`), { provider: 'fake-primary', model: 'mimo' })
  agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: profile === 'coding' ? 'fix bug' : 'diagnose deadlock' }] }))
  await agent.whenIdle()
  dispose()
  return { primary, luna, terra, events: [...agent.session.events] }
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
