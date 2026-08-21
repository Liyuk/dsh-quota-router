import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../src/config.ts'
import { initialDecision, matchProfile } from '../src/router.ts'

const example = resolveConfig({
  allowPaidFallback: false,
  sources: [
    { id: 'opencode-go', provider: 'opencode-go', tier: 'subscription', priority: 1, autoEligible: true },
    { id: 'token-share', provider: 'token-share', tier: 'free', priority: 2, autoEligible: true },
    { id: 'starchasing', provider: 'starchasing', tier: 'paid', priority: 3, autoEligible: true },
    { id: 'deepseek', provider: 'deepseek', tier: 'paid', priority: 4, autoEligible: false },
  ],
  profiles: [
    { id: 'coding', keywords: ['写代码', '修复', 'bug', 'fix', 'code'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-luna', starchasing: 'gpt-5.6-terra' } },
    { id: 'hard-coding', keywords: ['死锁', '并发', '性能优化', 'deadlock', 'concurrency'], modelBySource: { 'opencode-go': 'mimo-v2.5', 'token-share': 'gpt-5.6-terra', starchasing: 'gpt-5.6-terra' } },
    { id: 'planning', keywords: ['规划', '架构', 'plan', 'architecture'], modelBySource: { 'opencode-go': { model: 'deepseek-v4-flash', reasoningEffort: 'high' }, 'token-share': 'gpt-5.6-luna' } },
    { id: 'writing', keywords: ['文档', '教程', 'document', 'tutorial'], modelBySource: { 'opencode-go': 'deepseek-v4-flash', 'token-share': 'gpt-5.6-luna' } },
    { id: 'deep-thinking', keywords: ['深度思考', '复杂推理', 'hard reasoning'], modelBySource: { 'token-share': 'gpt-5.6-terra' } },
  ],
})

describe('published example scenarios', () => {
  it.each([
    ['coding', 'fix this bug', ['opencode-go/mimo-v2.5', 'token-share/gpt-5.6-luna']],
    ['hard-coding', 'diagnose this deadlock', ['opencode-go/mimo-v2.5', 'token-share/gpt-5.6-terra']],
    ['planning', 'plan the architecture', ['opencode-go/deepseek-v4-flash:high', 'token-share/gpt-5.6-luna']],
    ['writing', 'write a tutorial document', ['opencode-go/deepseek-v4-flash', 'token-share/gpt-5.6-luna']],
    ['deep-thinking', 'do hard reasoning', ['token-share/gpt-5.6-terra']],
  ])('routes %s through its documented automatic chain', (profileId, text, expected) => {
    const profile = matchProfile(example.profiles, text, false)
    expect(profile?.id).toBe(profileId)
    expect(profile?.candidates.filter((candidate) => candidate.autoEligible).map((candidate) => `${candidate.provider}/${candidate.model}${candidate.reasoningEffort === undefined ? '' : `:${candidate.reasoningEffort}`}`)).toEqual(expected)
    expect(profile === undefined ? undefined : initialDecision(profile, () => false)?.candidateIndex).toBe(0)
  })

  it('keeps visible paid mappings out of every automatic chain', () => {
    expect(example.profiles.flatMap((profile) => profile.candidates).filter((candidate) => candidate.sourceTier === 'paid').every((candidate) => !candidate.autoEligible)).toBe(true)
  })
})
