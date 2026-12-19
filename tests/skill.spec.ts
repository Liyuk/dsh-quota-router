import { describe, expect, it, vi } from 'vitest'
import { BUNDLED_SKILL_RANK, type SkillCandidate, type SkillProvider } from '@deepseek-ai/dsh-skill'
import { registerBundledSkill } from '../src/skill.ts'

describe('bundled configure-quota-router skill', () => {
  it('registers provider when skills service is present, lists bundled candidate, and strips frontmatter on get()', async () => {
    let provider: SkillProvider | undefined
    const providerDispose = vi.fn()
    const registerProvider = vi.fn((create: (control: unknown) => SkillProvider) => {
      provider = create({ signal: new AbortController().signal, invalidate: () => {} })
      return providerDispose
    })
    const ctx = {
      get: (name: string) => (name === 'skills' ? { registerProvider } : undefined),
    } as any

    const dispose = registerBundledSkill(ctx)
    expect(registerProvider).toHaveBeenCalledTimes(1)
    expect(provider).toBeDefined()

    const candidates = await provider!.list({})
    const list = Array.isArray(candidates) ? candidates : candidates.candidates
    expect(list).toHaveLength(1)

    const candidate = list[0] as SkillCandidate
    expect(candidate).toMatchObject({
      name: 'configure-quota-router',
      source: 'bundled',
      rank: BUNDLED_SKILL_RANK,
      invocation: {
        modelInvocable: true,
        userInvocable: true,
      },
      resourceBase: {
        kind: 'directory',
      },
    })
    expect(candidate.resourceBase?.kind).toBe('directory')
    if (candidate.resourceBase?.kind === 'directory') {
      // fileURLToPath yields backslashes on Windows; compare with normalized separators.
      expect(candidate.resourceBase.path.replace(/\\/g, '/')).toMatch(/skills\/configure-quota-router\/?$/)
    }

    const definition = await provider!.get(candidate, {})
    expect(definition).toBeDefined()
    expect(definition!.name).toBe('configure-quota-router')
    expect(definition!.content.startsWith('---')).toBe(false)
    expect(definition!.content).toContain('# Configure Quota Router')
    expect(definition!.content).toContain('cn-deepseek-peak')
    expect(definition!.content).toContain('sessionCacheAffinity')
    expect(definition!.content).toContain('dailyTokenBudget')

    dispose()
    expect(providerDispose).toHaveBeenCalledTimes(1)
  })

  it('is a safe no-op when skills service is absent', () => {
    const ctxWithNullGet = { get: () => undefined } as any
    const dispose1 = registerBundledSkill(ctxWithNullGet)
    expect(() => dispose1()).not.toThrow()

    const ctxWithoutGet = {} as any
    const dispose2 = registerBundledSkill(ctxWithoutGet)
    expect(() => dispose2()).not.toThrow()
  })
})
