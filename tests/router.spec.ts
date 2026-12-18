import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../src/config.ts'
import { classifyFailure, initialDecision, isRefusalFailure, matchProfile, nextDecision, routeKey } from '../src/router.ts'

const config = resolveConfig({
  sources: [
    { id: 'opencode', provider: 'opencode', tier: 'free', priority: 1 },
    { id: 'opencode-go', provider: 'opencode-go', tier: 'subscription', priority: 2 },
    { id: 'token-share', provider: 'token-share', tier: 'unlimited', priority: 3 },
    { id: 'starchasing', provider: 'starchasing', tier: 'paid', priority: 4, autoEligible: false },
  ],
  profiles: [
    {
      id: 'hard-coding',
      keywords: ['性能优化', 'deadlock'],
      modelBySource: {
        'opencode-go': 'mimo-v2.5',
        'token-share': 'gpt-5.6-terra',
        'starchasing': 'gpt-5.6-terra',
      },
    },
    {
      id: 'coding',
      keywords: ['修复', 'bug'],
      modelBySource: {
        'opencode-go': 'mimo-v2.5',
        'token-share': 'gpt-5.6-luna',
        'starchasing': 'gpt-5.6-terra',
      },
    },
    {
      id: 'simple',
      keywords: ['翻译'],
      modelBySource: {
        'opencode': 'mimo-v2.5-free',
        'token-share': 'gpt-5.4-mini',
        'starchasing': 'gpt-5.6-terra',
      },
    },
  ],
})

describe('quota source-chain routing (sources + modelBySource)', () => {
  it('validates source priority and rejects unknown source mappings', () => {
    const profile = { id: 'p', keywords: ['x'], modelBySource: { known: 'm' } }
    expect(() => resolveConfig({
      sources: [{ id: 'known', provider: 'p', tier: 'subscription', priority: 1.5 }],
      profiles: [profile],
    })).toThrow('priority must be a positive integer')
    expect(() => resolveConfig({
      sources: [{ id: 'known', provider: 'p', tier: 'subscription', priority: 1 }],
      profiles: [{ ...profile, modelBySource: { missing: 'm' } }],
    })).toThrow('references an unknown source')
  })

  it('uses declaration order to break priority ties and applies profile reasoning defaults', () => {
    const resolved = resolveConfig({
      sources: [
        { id: 'second', provider: 'p2', tier: 'unlimited', priority: 1 },
        { id: 'first', provider: 'p1', tier: 'subscription', priority: 1 },
      ],
      profiles: [{
        id: 'p', keywords: ['x'], reasoningEffort: 'medium', modelBySource: {
          second: 'm2',
          first: { model: 'm1', reasoningEffort: 'high' },
        },
      }],
    })
    expect(resolved.profiles[0]?.candidates).toMatchObject([
      { sourceId: 'second', reasoningEffort: 'medium' },
      { sourceId: 'first', reasoningEffort: 'high' },
    ])
  })

  it('retains disabled sources for observability while excluding them from auto routing', () => {
    const resolved = resolveConfig({
      sources: [
        { id: 'disabled', provider: 'p', tier: 'subscription', priority: 1, enabled: false },
        { id: 'active', provider: 'p', tier: 'unlimited', priority: 2 },
      ],
      profiles: [{ id: 'p', keywords: ['x'], modelBySource: { disabled: 'm1', active: 'm2' } }],
    })
    expect(resolved.profiles[0]?.candidates.map((candidate) => [candidate.sourceId, candidate.autoEligible])).toEqual([['disabled', false], ['active', true]])
  })

  it('requires an explicit global opt-in before paid sources enter automatic chains', () => {
    const base = {
      sources: [
        { id: 'free', provider: 'free', tier: 'free' as const, priority: 1 },
        { id: 'paid', provider: 'paid', tier: 'paid' as const, priority: 2, autoEligible: true },
      ],
      profiles: [{ id: 'p', keywords: ['x'], modelBySource: { free: 'm1', paid: 'm2' } }],
    }
    const blocked = resolveConfig(base).profiles[0]!
    expect(blocked.candidates.map((candidate) => candidate.autoEligible)).toEqual([true, false])
    const optedIn = resolveConfig({ ...base, allowPaidFallback: true }).profiles[0]!
    expect(optedIn.candidates.map((candidate) => candidate.autoEligible)).toEqual([true, true])
  })

  it('expands modelBySource into candidates ordered by global source priority', () => {
    const simple = config.profiles.find((profile) => profile.id === 'simple')!
    // sources priority: opencode(1) < token-share(3) < starchasing(4)
    expect(simple.candidates.map((c) => c.sourceId)).toEqual(['opencode', 'token-share', 'starchasing'])
    expect(simple.candidates.map((c) => c.provider)).toEqual(['opencode', 'token-share', 'starchasing'])
    expect(simple.candidates.map((c) => c.model)).toEqual(['mimo-v2.5-free', 'gpt-5.4-mini', 'gpt-5.6-terra'])
  })

  it('honors ordered first-match profile selection', () => {
    expect(matchProfile(config.profiles, '帮我修复这个性能优化 bug', false)?.id).toBe('hard-coding')
    expect(matchProfile(config.profiles, '帮我修复这个 bug', false)?.id).toBe('coding')
  })

  it('keeps the task identity so shared primary routes get distinct modelBySource fallbacks', () => {
    const coding = config.profiles.find((profile) => profile.id === 'coding')!
    const hard = config.profiles.find((profile) => profile.id === 'hard-coding')!
    const healthy = () => false
    const ordinary = initialDecision(coding, healthy)!
    const difficult = initialDecision(hard, healthy)!
    // both start on the same subscription source/model
    expect(ordinary.selection).toEqual({ provider: 'opencode-go', model: 'mimo-v2.5' })
    expect(difficult.selection).toEqual({ provider: 'opencode-go', model: 'mimo-v2.5' })
    // but fall forward to different unlimited models: coding→luna, hard→terra
    expect(nextDecision(coding, ordinary, healthy)?.selection).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-luna' })
    expect(nextDecision(hard, difficult, healthy)?.selection).toMatchObject({ provider: 'token-share', model: 'gpt-5.6-terra' })
  })

  it('uses an unambiguous health key when provider or model identifiers contain slashes', () => {
    expect(routeKey({ provider: 'p', model: 'a/b' })).not.toBe(routeKey({ provider: 'p/a', model: 'b' }))
  })

  it('skips cooled-down and paid(auto-ineligible) candidates', () => {
    const simple = config.profiles.find((profile) => profile.id === 'simple')!
    const coolingFree = (candidate: { provider: string; model: string }) => routeKey(candidate) === JSON.stringify(['opencode', 'mimo-v2.5-free', ''])
    // free is cooling → falls to token-share/mini; paid starchasing is never auto-picked
    expect(initialDecision(simple, coolingFree)?.selection).toMatchObject({ provider: 'token-share', model: 'gpt-5.4-mini' })
    const allCooling = () => true
    // paid candidate is autoEligible:false, so after free+mini are cooling there is no auto route
    expect(initialDecision(simple, allCooling)).toBeUndefined()
  })

  it('never auto-selects a paid source', () => {
    const coding = config.profiles.find((profile) => profile.id === 'coding')!
    // subscription source is cooling; expected to skip it and land on unlimited; paid stays out
    const subscriptionCooling = (candidate: { provider: string }) => candidate.provider === 'opencode-go'
    expect(initialDecision(coding, subscriptionCooling)?.selection.provider).toBe('token-share')
    // even with all cheaper sources cooling, paid must never be auto-selected
    const freeUnlimitedCooling = (candidate: { provider: string }) => candidate.provider !== 'starchasing'
    expect(initialDecision(coding, freeUnlimitedCooling)).toBeUndefined()
  })

  it('classifies stable, transient and unrelated failures conservatively', () => {
    expect(classifyFailure({ code: 'INSUFFICIENT_BALANCE' })).toBe('stable')
    expect(classifyFailure({ status: 403 })).toBe('stable')
    expect(classifyFailure({ code: 'TIMEOUT' })).toBe('transient')
    expect(classifyFailure({ status: 429 })).toBe('transient')
    expect(classifyFailure({ status: 502 })).toBe('transient')
    expect(classifyFailure({ code: 'INVALID_REQUEST', status: 400, message: 'Error from provider (Console Go): No allowed providers are available for the selected model. provider.only permits only tencent.' })).toBe('stable')
    expect(classifyFailure({ code: 'INVALID_REQUEST', status: 400 })).toBe('other')
    expect(classifyFailure({ code: 'INVALID_REQUEST', status: 400, message: 'No allowed models are available for this request' })).toBe('other')
    expect(classifyFailure({ code: 'CONTEXT_WINDOW_EXCEEDED' })).toBe('other')
  })

  it('classifies 402, account quota/billing codes, and 400 billing messages as stable', () => {
    expect(classifyFailure({ status: 402 })).toBe('stable')
    expect(classifyFailure({ code: 'HTTP_402' })).toBe('stable')
    expect(classifyFailure({ code: 'ACCOUNT_QUOTA' })).toBe('stable')
    expect(classifyFailure({ code: 'ACCOUNT_SIGN_IN_REQUIRED' })).toBe('stable')
    expect(classifyFailure({ code: 'ACCOUNT_TOKEN_INVALID' })).toBe('stable')
    expect(classifyFailure({ code: 'PAYMENT_REQUIRED' })).toBe('stable')
    expect(classifyFailure({ code: 'BILLING' })).toBe('stable')
    expect(classifyFailure({ code: 'INVALID_REQUEST', message: 'Your credit balance is too low to access the API.' })).toBe('stable')
    expect(classifyFailure({ status: 400, message: 'Insufficient balance in account' })).toBe('stable')
    expect(classifyFailure({ status: 400, message: 'insufficient_quota for project' })).toBe('stable')
  })

  it('detects content refusal failures via isRefusalFailure while classifying them as other', () => {
    const refusedCode = { code: 'CONTENT_REFUSED', status: 400 }
    const filterCode = { code: 'CONTENT_FILTER' }
    const policy400 = { status: 400, message: 'Blocked by content policy filter' }
    const safetyInvalid = { code: 'INVALID_REQUEST', message: 'Rejected by safety_system' }
    const normal400 = { status: 400, message: 'Malformed JSON body' }

    expect(isRefusalFailure(refusedCode)).toBe(true)
    expect(isRefusalFailure(filterCode)).toBe(true)
    expect(isRefusalFailure(policy400)).toBe(true)
    expect(isRefusalFailure(safetyInvalid)).toBe(true)
    expect(isRefusalFailure(normal400)).toBe(false)

    expect(classifyFailure(refusedCode)).toBe('other')
    expect(classifyFailure(filterCode)).toBe('other')
    expect(classifyFailure(policy400)).toBe('other')
    expect(classifyFailure(safetyInvalid)).toBe('other')
  })

  it('resolves stableCooldownMs with 900_000 default, allows 0, and rejects negative', () => {
    const base = {
      sources: [{ id: 's1', provider: 'p1', tier: 'free' as const, priority: 1 }],
      profiles: [{ id: 'p', keywords: ['x'], modelBySource: { s1: 'm1' } }],
    }
    expect(resolveConfig(base).stableCooldownMs).toBe(900_000)
    expect(resolveConfig({ ...base, stableCooldownMs: 0 }).stableCooldownMs).toBe(0)
    expect(() => resolveConfig({ ...base, stableCooldownMs: -1 })).toThrow('stableCooldownMs')
  })

  it('rejects manual and emergency sources from auto routing', () => {
    const resolved = resolveConfig({
      sources: [
        { id: 'paid', provider: 'p', tier: 'paid', priority: 1, autoEligible: false },
        { id: 'manual', provider: 'p', tier: 'manual', priority: 2 },
        { id: 'emergency', provider: 'p', tier: 'emergency', priority: 3 },
      ],
      profiles: [{ id: 't', keywords: ['t'], modelBySource: { paid: 'p1', manual: 'p2', emergency: 'p3' } }],
    })
    expect(resolved.profiles[0]?.candidates.every((candidate) => candidate.autoEligible === false)).toBe(true)
  })
})
