import { describe, expect, it } from 'vitest'
import { changedUserConfig, configErrors, eligibility, normalizeConfig, projectedChains, trimConfig, type Snapshot } from '../src/client/Settings.tsx'

describe('quota-router settings projections', () => {
  it('normalizes defaults without losing configured sources and profiles', () => {
    const normalized = normalizeConfig({ sources: [{ id: 'free', provider: 'p', tier: 'free', priority: 1 }], profiles: [{ id: 'coding', keywords: ['bug'], modelBySource: { free: 'm1' } }] })
    expect(normalized).toMatchObject({ enabled: true, matchCase: false, transientFailureThreshold: 2, cooldownMs: 60_000, ledgerLimit: 200, allowPaidFallback: false })
    expect(normalized.sources[0]?.id).toBe('free')
  })

  it('projects source priority and explicit paid/manual safety', () => {
    const draft = normalizeConfig({
      sources: [
        { id: 'paid', provider: 'paid-provider', tier: 'paid', priority: 2 },
        { id: 'free', provider: 'free-provider', tier: 'free', priority: 1 },
        { id: 'manual', provider: 'manual-provider', tier: 'manual', priority: 3 },
      ],
      profiles: [{ id: 'coding', keywords: ['bug'], modelBySource: { paid: 'expensive', free: 'cheap', manual: 'manual-model' } }],
    })
    const candidates = projectedChains(draft)[0]!.candidates
    expect(candidates.map((candidate) => candidate.source.id)).toEqual(['free', 'paid', 'manual'])
    expect(candidates.map((candidate) => candidate.status.automatic)).toEqual([true, false, false])
    expect(eligibility(draft.sources[0]!, true).automatic).toBe(true)
  })

  it('rejects duplicate or dangling configuration before save', () => {
    const draft = normalizeConfig({
      sources: [
        { id: 'same', provider: 'p1', tier: 'free', priority: 1 },
        { id: 'same', provider: 'p2', tier: 'subscription', priority: 1 },
      ],
      profiles: [{ id: 'coding', keywords: [], modelBySource: { missing: '' } }],
    })
    expect(configErrors(draft)).toEqual(expect.arrayContaining([
      '来源 ID 重复：same',
      '优先级 1 重复；请明确排序',
      '任务 coding 至少需要一个关键词',
      '任务 coding 引用了不存在的来源：missing',
      '任务 coding 的 missing 缺少模型 ID',
    ]))
  })

  it('normalizes v2.0 policy defaults and preserves configured v2.0 fields', () => {
    const normalizedDefaults = normalizeConfig({})
    expect(normalizedDefaults).toMatchObject({
      sessionCacheAffinity: false,
      notifyOnSwitch: false,
      dailyTokenBudget: {},
      budgetAction: 'block',
      budgetTimezone: 'UTC',
    })
    expect(normalizedDefaults.persistence).toBeUndefined()

    const configured = normalizeConfig({
      sessionCacheAffinity: true,
      notifyOnSwitch: true,
      dailyTokenBudget: { free: 100_000 },
      budgetAction: 'warn',
      budgetTimezone: 'Asia/Shanghai',
      persistence: { path: '/tmp/quota-budgets.jsonl' },
      sources: [
        {
          id: 'ds',
          provider: 'deepseek',
          tier: 'payg',
          priority: 1,
          schedule: { preset: 'cn-deepseek-peak', action: 'deprioritize' },
        },
      ],
      profiles: [
        {
          id: 'fast',
          keywords: ['fix'],
          modelBySource: { ds: 'deepseek-chat' },
          sticky: true,
          escalateTo: 'deep',
          escalateAfterFailures: 3,
          escalateKeywords: ['architecture'],
        },
        {
          id: 'deep',
          keywords: ['design'],
          modelBySource: { ds: 'deepseek-reasoner' },
        },
      ],
    })
    expect(configured.sources[0]?.schedule).toEqual({ preset: 'cn-deepseek-peak', action: 'deprioritize' })
    expect(configured.profiles[0]).toMatchObject({
      sticky: true,
      escalateTo: 'deep',
      escalateAfterFailures: 3,
      escalateKeywords: ['architecture'],
    })
    expect(configured.persistence).toEqual({ path: '/tmp/quota-budgets.jsonl' })
  })

  it('validates v2.0 dailyTokenBudget, budgetTimezone, escalateTo cycles, and escalateAfterFailures', () => {
    const draft = normalizeConfig({
      dailyTokenBudget: { free: -10, '': 100, ok: 0 },
      budgetTimezone: 'Invalid/Timezone',
      sources: [{ id: 's1', provider: 'p1', tier: 'free', priority: 1 }],
      profiles: [
        { id: 'a', keywords: ['a'], modelBySource: { s1: 'm1' }, escalateTo: 'b', escalateAfterFailures: 0 },
        { id: 'b', keywords: ['b'], modelBySource: { s1: 'm1' }, escalateTo: 'a' },
        { id: 'c', keywords: ['c'], modelBySource: { s1: 'm1' }, escalateTo: 'c' },
        { id: 'd', keywords: ['d'], modelBySource: { s1: 'm1' }, escalateTo: 'missing-profile' },
      ],
    })
    expect(configErrors(draft)).toEqual(expect.arrayContaining([
      '日 Token 预算的来源或 Tier Key 不能为空',
      '日 Token 预算 free 必须是非负整数',
      '预算时区无效：Invalid/Timezone',
      '任务 a 的 escalateTo 形成循环：a',
      '任务 a 的失败升级阈值必须是正整数',
      '任务 b 的 escalateTo 形成循环：b',
      '任务 c 的 escalateTo 不能指向自身',
      '任务 d 的 escalateTo 指向了不存在的任务：missing-profile',
    ]))
  })

  it('diffs and persists v2.0 fields via changedUserConfig and trimConfig', () => {
    const baseValue = {
      sources: [{ id: 's1', provider: 'p1', tier: 'free' as const, priority: 1 }],
      profiles: [
        { id: 'fast', keywords: ['fix'], modelBySource: { s1: 'm1' } },
        { id: 'hard', keywords: ['arch'], modelBySource: { s1: 'm2' } },
      ],
      persistence: { path: '/tmp/old.jsonl' },
    }
    const snapshot: Snapshot = {
      namespace: 'quota-router',
      value: baseValue,
      user: { persistence: { path: '/tmp/old.jsonl' } },
      revision: 1,
      writable: true,
    }
    const draft = normalizeConfig(baseValue)
    draft.sessionCacheAffinity = true
    draft.notifyOnSwitch = true
    draft.dailyTokenBudget = { ' s1 ': 50_000 }
    draft.budgetAction = 'warn'
    draft.budgetTimezone = ' Asia/Shanghai '
    delete draft.persistence
    draft.sources[0]!.schedule = { preset: 'cn-deepseek-peak', action: 'block' }
    draft.profiles[0]!.sticky = false
    draft.profiles[0]!.escalateTo = 'hard'
    draft.profiles[0]!.escalateAfterFailures = 3
    draft.profiles[0]!.escalateKeywords = [' refactor ', '']

    const trimmed = trimConfig(draft)
    const userDiff = changedUserConfig(snapshot, trimmed)
    expect(userDiff).toMatchObject({
      sessionCacheAffinity: true,
      notifyOnSwitch: true,
      dailyTokenBudget: { s1: 50_000 },
      budgetAction: 'warn',
      budgetTimezone: 'Asia/Shanghai',
    })
    expect('persistence' in userDiff).toBe(false)
    expect(userDiff.sources?.[0]?.schedule).toEqual({ preset: 'cn-deepseek-peak', action: 'block' })
    expect(userDiff.profiles?.[0]).toMatchObject({
      sticky: false,
      escalateTo: 'hard',
      escalateAfterFailures: 3,
      escalateKeywords: ['refactor'],
    })
  })
})
