import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../src/config.ts'
import { classifyFailure, initialDecision, matchProfile, nextDecision, routeKey } from '../src/router.ts'

const config = resolveConfig({
  profiles: [
    {
      id: 'hard-coding',
      keywords: ['性能优化', 'deadlock'],
      candidates: [
        { provider: 'opencode-go', model: 'mimo-v2.5', sourceTier: 'subscription' },
        { provider: 'token-share', model: 'gpt-5.6-terra', sourceTier: 'unlimited' },
      ],
    },
    {
      id: 'coding',
      keywords: ['修复', 'bug'],
      candidates: [
        { provider: 'opencode-go', model: 'mimo-v2.5', sourceTier: 'subscription' },
        { provider: 'token-share', model: 'gpt-5.6-luna', sourceTier: 'unlimited' },
      ],
    },
    {
      id: 'simple',
      keywords: ['翻译'],
      candidates: [
        { provider: 'opencode', model: 'mimo-v2.5-free', sourceTier: 'free' },
        { provider: 'token-share', model: 'gpt-5.4-mini', sourceTier: 'unlimited' },
        { provider: 'starchasing', model: 'gpt-5.6-terra', sourceTier: 'paid', autoEligible: false },
      ],
    },
  ],
})

describe('quota candidate-chain routing', () => {
  it('honors ordered first-match profile selection', () => {
    expect(matchProfile(config.profiles, '帮我修复这个性能优化 bug', false)?.id).toBe('hard-coding')
    expect(matchProfile(config.profiles, '帮我修复这个 bug', false)?.id).toBe('coding')
  })

  it('keeps the profile identity when shared primary routes need distinct fallbacks', () => {
    const coding = config.profiles.find((profile) => profile.id === 'coding')!
    const hard = config.profiles.find((profile) => profile.id === 'hard-coding')!
    const healthy = () => false
    const ordinary = initialDecision(coding, healthy)!
    const difficult = initialDecision(hard, healthy)!
    expect(ordinary.selection).toEqual(difficult.selection)
    expect(nextDecision(coding, ordinary, healthy)?.selection).toMatchObject({ model: 'gpt-5.6-luna' })
    expect(nextDecision(hard, difficult, healthy)?.selection).toMatchObject({ model: 'gpt-5.6-terra' })
  })

  it('skips cooled-down and auto-ineligible candidates', () => {
    const simple = config.profiles.find((profile) => profile.id === 'simple')!
    const coolingFirst = (candidate: { provider: string; model: string }) => routeKey(candidate) === 'opencode/mimo-v2.5-free/'
    expect(initialDecision(simple, coolingFirst)?.selection).toMatchObject({ model: 'gpt-5.4-mini' })
    const allCooling = () => true
    expect(initialDecision(simple, allCooling)).toBeUndefined()
  })

  it('classifies stable, transient and unrelated failures conservatively', () => {
    expect(classifyFailure({ code: 'INSUFFICIENT_BALANCE' })).toBe('stable')
    expect(classifyFailure({ status: 403 })).toBe('stable')
    expect(classifyFailure({ code: 'TIMEOUT' })).toBe('transient')
    expect(classifyFailure({ status: 502 })).toBe('transient')
    expect(classifyFailure({ code: 'CONTEXT_WINDOW_EXCEEDED' })).toBe('other')
  })

  it('rejects manual and emergency candidates from auto routing', () => {
    expect(resolveConfig({
      profiles: [{
        id: 'manual-only', keywords: ['manual'], candidates: [
          { provider: 'p', model: 'manual', sourceTier: 'manual' },
          { provider: 'p', model: 'emergency', sourceTier: 'emergency' },
        ],
      }],
    }).profiles[0]?.candidates.every((candidate) => candidate.autoEligible === false)).toBe(true)
  })
})
