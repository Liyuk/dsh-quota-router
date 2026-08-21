import { describe, expect, it } from 'vitest'
import { configErrors, eligibility, normalizeConfig, projectedChains } from '../src/client/Settings.tsx'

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
})
