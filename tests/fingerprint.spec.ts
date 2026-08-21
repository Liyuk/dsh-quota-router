import { describe, expect, it } from 'vitest'
import { createFingerprint, createRouteFingerprint, stableStringify } from '../src/fingerprint.ts'

describe('stable fingerprints', () => {
  it('ignores object insertion order, including nested objects', () => {
    expect(stableStringify({ b: 2, a: { d: 4, c: 3 } })).toBe(stableStringify({ a: { c: 3, d: 4 }, b: 2 }))
    expect(createFingerprint({ b: 2, a: 1 })).toBe(createFingerprint({ a: 1, b: 2 }))
  })

  it('preserves array order', () => {
    expect(createFingerprint(['coding', 'analysis'])).not.toBe(createFingerprint(['analysis', 'coding']))
  })

  it('distinguishes omitted values from explicit undefined values', () => {
    expect(stableStringify({})).not.toBe(stableStringify({ reasoningEffort: undefined }))
  })

  it('matches the SHA-256 known vector for a canonical value', () => {
    expect(createFingerprint('hello')).toBe('5aa762ae383fbb727af3c7a36d4940a5b8c40a989452d2304fc958ff3f354e7a')
  })

  it('only fingerprints route facts supplied by the route snapshot', () => {
    const base = {
      policyVersion: 'legacy-v1',
      policyFingerprint: 'policy-a',
      profileId: 'coding',
      candidateIndex: 0,
      candidateIdentity: 'coding/opencode-go',
      selection: { provider: 'opencode-go', model: 'mimo-v2.5' },
      sourceTier: 'subscription',
      host: { providerActive: true, modelResolved: true },
    }
    expect(createRouteFingerprint(base)).toBe(createRouteFingerprint({ ...base, timestamp: 1, prompt: 'secret' }))
    expect(createRouteFingerprint(base)).not.toBe(createRouteFingerprint({ ...base, policyFingerprint: 'policy-b' }))
    expect(createRouteFingerprint(base)).not.toBe(createRouteFingerprint({ ...base, profileId: 'hard-coding' }))
    expect(createRouteFingerprint(base)).not.toBe(createRouteFingerprint({ ...base, candidateIdentity: 'hard-coding/opencode-go' }))
    expect(createRouteFingerprint(base)).not.toBe(createRouteFingerprint({ ...base, host: { providerActive: false, modelResolved: true } }))
  })
})
