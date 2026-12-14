import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../src/config.ts'
import {
  effectiveCandidateOrder,
  effectiveCandidatePriority,
  isInPeakWindow,
  isScheduleBlocked,
} from '../src/schedule.ts'
import type { SourceScheduleConfig } from '../src/types.ts'

function cst(isoLocal: string): number {
  return Date.parse(`${isoLocal}+08:00`)
}

describe('peak-hour / time-window schedule', () => {
  it('detects cn-deepseek-peak during weekday morning and afternoon peak hours', () => {
    const schedule: SourceScheduleConfig = { preset: 'cn-deepseek-peak' }
    expect(isInPeakWindow(schedule, cst('2025-05-12T09:00:00'))).toBe(true) // Mon 09:00
    expect(isInPeakWindow(schedule, cst('2025-05-12T10:00:00'))).toBe(true) // Mon 10:00
    expect(isInPeakWindow(schedule, cst('2025-05-14T15:30:00'))).toBe(true) // Wed 15:30
    expect(isInPeakWindow(schedule, cst('2025-05-12T12:00:00'))).toBe(false) // Mon 12:00 (exclusive end)
    expect(isInPeakWindow(schedule, cst('2025-05-12T14:00:00'))).toBe(true) // Mon 14:00
    expect(isInPeakWindow(schedule, cst('2025-05-12T18:00:00'))).toBe(false) // Mon 18:00 (exclusive end)
  })

  it('returns false during off-peak and weekends for cn-deepseek-peak', () => {
    const schedule: SourceScheduleConfig = { preset: 'cn-deepseek-peak' }
    expect(isInPeakWindow(schedule, cst('2025-05-12T12:30:00'))).toBe(false) // Mon lunch break
    expect(isInPeakWindow(schedule, cst('2025-05-12T20:00:00'))).toBe(false) // Mon evening
    expect(isInPeakWindow(schedule, cst('2025-05-17T10:00:00'))).toBe(false) // Sat morning
    expect(isInPeakWindow(schedule, cst('2025-05-18T15:00:00'))).toBe(false) // Sun afternoon
  })

  it('honors holidays and workdays overrides in cn-deepseek-peak', () => {
    const schedule: SourceScheduleConfig = {
      preset: 'cn-deepseek-peak',
      holidays: ['2025-05-12'],
      workdays: ['2025-05-17'],
    }
    // Monday holiday -> not peak
    expect(isInPeakWindow(schedule, cst('2025-05-12T10:00:00'))).toBe(false)
    // Saturday makeup workday -> peak
    expect(isInPeakWindow(schedule, cst('2025-05-17T10:00:00'))).toBe(true)
    // Saturday makeup workday outside peak hours -> not peak
    expect(isInPeakWindow(schedule, cst('2025-05-17T12:30:00'))).toBe(false)
  })

  it('evaluates custom windows with timezone and optional days', () => {
    const schedule: SourceScheduleConfig = {
      windows: [
        { days: [1, 3], start: '09:30', end: '11:30', timezone: 'America/New_York' },
        { start: '22:00', end: '24:00' }, // UTC, every day
      ],
    }
    // 2025-05-12 is Monday; EDT is UTC-4 -> 10:00 EDT = 14:00 UTC
    expect(isInPeakWindow(schedule, Date.parse('2025-05-12T14:00:00Z'))).toBe(true)
    // 2025-05-13 is Tuesday -> not in [1, 3] at 10:00 EDT
    expect(isInPeakWindow(schedule, Date.parse('2025-05-13T14:00:00Z'))).toBe(false)
    // 23:00 UTC matches second window on any day
    expect(isInPeakWindow(schedule, Date.parse('2025-05-13T23:00:00Z'))).toBe(true)
  })

  it('handles deprioritize vs block and reorders candidates during peak hours', () => {
    const resolved = resolveConfig({
      sources: [
        {
          id: 'primary-peak-deprio',
          provider: 'p1',
          tier: 'subscription',
          priority: 1,
          schedule: { preset: 'cn-deepseek-peak', action: 'deprioritize' },
        },
        {
          id: 'secondary-steady',
          provider: 'p2',
          tier: 'unlimited',
          priority: 2,
        },
        {
          id: 'tertiary-peak-block',
          provider: 'p3',
          tier: 'quota',
          priority: 3,
          schedule: { preset: 'cn-deepseek-peak', action: 'block' },
        },
      ],
      profiles: [
        {
          id: 'coding',
          keywords: ['bug'],
          modelBySource: {
            'primary-peak-deprio': 'm1',
            'secondary-steady': 'm2',
            'tertiary-peak-block': 'm3',
          },
        },
      ],
    })

    const profile = resolved.profiles[0]!
    const peakNow = cst('2025-05-12T10:00:00')
    const offPeakNow = cst('2025-05-12T20:00:00')

    // During peak: deprio source has priority 1001, steady has 2, block has 3 (blocked)
    expect(effectiveCandidatePriority(profile.candidates[0]!, peakNow)).toBe(1001)
    expect(effectiveCandidatePriority(profile.candidates[1]!, peakNow)).toBe(2)
    expect(isScheduleBlocked(profile.candidates[0]!, peakNow)).toBe(false)
    expect(isScheduleBlocked(profile.candidates[2]!, peakNow)).toBe(true)

    expect(effectiveCandidateOrder(profile, peakNow).map((c) => c.sourceId)).toEqual([
      'secondary-steady',
      'tertiary-peak-block',
      'primary-peak-deprio',
    ])

    // Off-peak: original priority order restored and nothing blocked
    expect(effectiveCandidateOrder(profile, offPeakNow).map((c) => c.sourceId)).toEqual([
      'primary-peak-deprio',
      'secondary-steady',
      'tertiary-peak-block',
    ])
    expect(isScheduleBlocked(profile.candidates[2]!, offPeakNow)).toBe(false)
  })

  it('validates schedule time and date formats in resolveConfig', () => {
    const baseSource = { id: 's1', provider: 'p1', tier: 'subscription' as const, priority: 1 }
    const baseProfile = { id: 'p', keywords: ['k'], modelBySource: { s1: 'm1' } }

    expect(() => resolveConfig({
      sources: [{ ...baseSource, schedule: { windows: [{ start: '25:00', end: '24:00' }] } }],
      profiles: [baseProfile],
    })).toThrow('HH:MM')

    expect(() => resolveConfig({
      sources: [{ ...baseSource, schedule: { windows: [{ start: '09:00', end: '24:01' }] } }],
      profiles: [baseProfile],
    })).toThrow('HH:MM')

    expect(() => resolveConfig({
      sources: [{ ...baseSource, schedule: { preset: 'cn-deepseek-peak', holidays: ['2025/05/12'] } }],
      profiles: [baseProfile],
    })).toThrow('YYYY-MM-DD')

    expect(() => resolveConfig({
      sources: [{ ...baseSource, schedule: { preset: 'cn-deepseek-peak', workdays: ['2025-02-30'] } }],
      profiles: [baseProfile],
    })).toThrow('valid calendar date')
  })
})
