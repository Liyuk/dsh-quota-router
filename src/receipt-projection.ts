import type { RouteReceipt, SessionReceiptSnapshot, SessionReceiptStatus, SessionReceiptTurn, UsageTotals } from './types.ts'

type ProjectionInput = {
  sessionId: string
  receipts: readonly RouteReceipt[]
  usageByTier: Record<string, UsageTotals>
  droppedReceipts: number
  deduplicated: number
  conflicts: number
  observed?: boolean
}

function cloneReceipt(receipt: RouteReceipt): RouteReceipt {
  return {
    ...receipt,
    ...(receipt.route === undefined ? {} : { route: { ...receipt.route } }),
    ...(receipt.usage === undefined ? {} : { usage: { ...receipt.usage } }),
  }
}

function routeLabel(receipt: RouteReceipt | undefined): string | undefined {
  if (receipt?.route === undefined) return undefined
  return `${receipt.route.provider}/${receipt.route.model}`
}

function statusFor(events: readonly RouteReceipt[]): SessionReceiptStatus {
  const last = events.at(-1)?.eventType
  if (last === 'completed') return 'completed'
  if (last === 'failed' || last === 'refused') return 'failed'
  if (last === 'fallback' || last === 'escalated') return 'fallback'
  if (last === 'selected' || last === 'retried' || last === 'cooldown') return 'active'
  return 'unknown'
}

function cloneUsageByTier(usageByTier: Record<string, UsageTotals>): Record<string, UsageTotals> {
  return Object.fromEntries(Object.entries(usageByTier).map(([tier, usage]) => [tier, { ...usage }]))
}

export function projectSessionReceipt(input: ProjectionInput): SessionReceiptSnapshot {
  const receipts = input.receipts
    .filter((receipt) => receipt.sessionId === input.sessionId)
    .map(cloneReceipt)
    .sort((left, right) => left.occurredAt.localeCompare(right.occurredAt) || (left.sequence ?? 0) - (right.sequence ?? 0) || left.eventId.localeCompare(right.eventId))
  const byTurn = new Map<string, RouteReceipt[]>()
  for (const receipt of receipts) {
    const turnId = receipt.turnId === undefined ? 'unknown' : String(receipt.turnId)
    const events = byTurn.get(turnId) ?? []
    events.push(receipt)
    byTurn.set(turnId, events)
  }
  const turns: SessionReceiptTurn[] = [...byTurn].map(([turnId, events]) => {
    const first = events.find((event) => event.eventType === 'selected') ?? events[0]
    const last = [...events].reverse().find((event) => event.route !== undefined) ?? events.at(-1)
    const profileId = events.find((event) => event.profileId !== undefined)?.profileId
    const firstRoute = routeLabel(first)
    const finalRoute = routeLabel(last)
    return {
      turnId,
      ...(profileId === undefined ? {} : { profileId }),
      events,
      status: statusFor(events),
      ...(firstRoute === undefined ? {} : { firstRoute }),
      ...(finalRoute === undefined ? {} : { finalRoute }),
    }
  }).sort((left, right) => left.turnId.localeCompare(right.turnId, undefined, { numeric: true }))
  const summary = {
    turns: turns.length,
    selected: receipts.filter((receipt) => receipt.eventType === 'selected').length,
    retries: receipts.filter((receipt) => receipt.eventType === 'retried').length,
    fallbacks: receipts.filter((receipt) => receipt.eventType === 'fallback').length,
    cooldowns: receipts.filter((receipt) => receipt.eventType === 'cooldown').length,
    escalations: receipts.filter((receipt) => receipt.eventType === 'escalated').length,
    completed: receipts.filter((receipt) => receipt.eventType === 'completed').length,
    failed: receipts.filter((receipt) => receipt.eventType === 'failed').length,
    refusals: receipts.filter((receipt) => receipt.eventType === 'refused').length,
  }
  const policy = receipts.find((receipt) => receipt.policyFingerprint !== undefined || receipt.policyVersion !== undefined)
  return {
    sessionId: input.sessionId,
    ...(policy?.policyVersion === undefined ? {} : { policyVersion: policy.policyVersion }),
    ...(policy?.policyFingerprint === undefined ? {} : { policyFingerprint: policy.policyFingerprint }),
    receipts,
    turns,
    summary,
    usageByTier: cloneUsageByTier(input.usageByTier),
    completeness: input.observed === false ? 'not-available' : input.droppedReceipts > 0 ? 'truncated' : 'complete-in-process',
    droppedReceipts: input.droppedReceipts,
    deduplicated: input.deduplicated,
    conflicts: input.conflicts,
  }
}
