import type { ResolvedCandidate, ResolvedProfile, SourceScheduleConfig } from './types.ts'

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
}

const formatterCache = new Map<string, Intl.DateTimeFormat>()

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone)
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    formatterCache.set(timeZone, formatter)
  }
  return formatter
}

interface ZonedParts {
  date: string
  weekday: number
  hhmm: string
}

function formatZoned(nowMs: number, timeZone: string): ZonedParts {
  const parts = getFormatter(timeZone).formatToParts(new Date(nowMs))
  let year = ''
  let month = ''
  let day = ''
  let weekday = 0
  let hour = ''
  let minute = ''
  for (const part of parts) {
    switch (part.type) {
      case 'year':
        year = part.value
        break
      case 'month':
        month = part.value
        break
      case 'day':
        day = part.value
        break
      case 'weekday':
        weekday = WEEKDAY_MAP[part.value] ?? 0
        break
      case 'hour':
        hour = part.value
        break
      case 'minute':
        minute = part.value
        break
    }
  }
  return {
    date: `${year}-${month}-${day}`,
    weekday,
    hhmm: `${hour}:${minute}`,
  }
}

function inTimeRange(hhmm: string, start: string, end: string): boolean {
  return start <= hhmm && hhmm < end
}

export function isInPeakWindow(schedule: SourceScheduleConfig | undefined, now: number = Date.now()): boolean {
  if (schedule === undefined) return false

  if (schedule.preset === 'cn-deepseek-peak') {
    const { date, weekday, hhmm } = formatZoned(now, 'Asia/Shanghai')
    const isWorkday = schedule.workdays?.includes(date) === true
      ? true
      : schedule.holidays?.includes(date) === true
        ? false
        : weekday >= 1 && weekday <= 5
    if (isWorkday && (inTimeRange(hhmm, '09:00', '12:00') || inTimeRange(hhmm, '14:00', '18:00'))) {
      return true
    }
  }

  if (schedule.windows !== undefined) {
    for (const win of schedule.windows) {
      const { weekday, hhmm } = formatZoned(now, win.timezone ?? 'UTC')
      if (win.days !== undefined && !win.days.includes(weekday)) continue
      if (inTimeRange(hhmm, win.start, win.end)) return true
    }
  }

  return false
}

export function isScheduleBlocked(candidate: ResolvedCandidate, now: number = Date.now()): boolean {
  return candidate.schedule?.action === 'block' && isInPeakWindow(candidate.schedule, now)
}

export function effectiveCandidatePriority(candidate: ResolvedCandidate, now: number = Date.now()): number {
  const action = candidate.schedule?.action ?? 'deprioritize'
  if (action === 'deprioritize' && isInPeakWindow(candidate.schedule, now)) {
    return candidate.schedule?.peakPriority ?? (1000 + candidate.priority)
  }
  return candidate.priority
}

export function effectiveCandidateOrder(profile: ResolvedProfile, now: number = Date.now()): ResolvedCandidate[] {
  return profile.candidates
    .map((candidate, originalIndex) => ({
      candidate,
      originalIndex,
      priority: effectiveCandidatePriority(candidate, now),
    }))
    .sort((a, b) => a.priority - b.priority || a.originalIndex - b.originalIndex)
    .map((entry) => entry.candidate)
}
