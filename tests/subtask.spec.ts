import { describe, expect, it } from 'vitest'
import {
  resolveModelPolicies,
  SubtaskRouter,
  type ModelPoliciesConfig,
  type RouteTelemetryEvent,
  type SubtaskRouteRequest,
} from '../src/subtask.ts'

const policies: ModelPoliciesConfig = {
  'default': {
    taskClass: 'default', complexity: 'medium', precision: 'normal', capabilityFloor: 'balanced',
    primary: 'opencode-go/mimo-v2.5', fallback: ['token-share/gpt-5.6-luna'], fallbackMode: 'auto',
  },
  'simple': {
    taskClass: 'simple', complexity: 'low', precision: 'normal', capabilityFloor: 'economy',
    primary: 'opencode/mimo-v2.5-free', fallback: ['token-share/gpt-5.4-mini'], fallbackMode: 'auto',
  },
  'coding': {
    taskClass: 'coding', complexity: 'medium', precision: 'normal', capabilityFloor: 'balanced',
    primary: 'opencode-go/mimo-v2.5', fallback: ['token-share/gpt-5.6-luna'], fallbackMode: 'auto',
  },
  'coding-high': {
    taskClass: 'coding', complexity: 'high', precision: 'high', capabilityFloor: 'strong',
    primary: 'opencode-go/mimo-v2.5', fallback: ['token-share/gpt-5.6-terra'], fallbackMode: 'auto',
  },
  'research-critical': {
    taskClass: 'research', complexity: 'high', precision: 'critical', capabilityFloor: 'critical',
    primary: 'token-share/gpt-5.6-terra', fallback: ['starchasing/gpt-5.6-terra'], fallbackMode: 'none',
  },
}

function request(overrides: Partial<SubtaskRouteRequest> = {}): SubtaskRouteRequest {
  return {
    taskId: 'task-1',
    subtaskId: 'subtask-1',
    contractVersion: 'v1',
    contractHash: 'hash-aaaa-0001',
    taskClass: 'coding',
    complexity: 'medium',
    precision: 'normal',
    ...overrides,
  }
}

function router(overrides: ConstructorParameters<typeof SubtaskRouter>[0] extends infer T ? Partial<T & object> : never = {}) {
  return new SubtaskRouter({ policies, ...overrides })
}

describe('resolveModelPolicies', () => {
  it('validates capability tiers, fallback mode and non-empty primary', () => {
    expect(() => resolveModelPolicies({ p: { ...policies['coding']!, primary: ' ' } })).toThrow('primary')
    expect(() => resolveModelPolicies({ p: { ...policies['coding']!, capabilityFloor: 'huge' as never } })).toThrow('capabilityFloor')
    expect(() => resolveModelPolicies({ p: { ...policies['coding']!, fallbackMode: 'sometimes' as never } })).toThrow('fallbackMode')
    expect(resolveModelPolicies(policies)).toHaveLength(5)
  })
})

describe('SubtaskRouter route()', () => {
  it('routes by explicit taskClass/complexity/precision without keyword matching', () => {
    const result = router().route(request())
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.lease.policyId).toBe('coding')
    expect(result.lease.selectedModel).toBe('opencode-go/mimo-v2.5')
    expect(result.lease.fallbackModels).toEqual(['token-share/gpt-5.6-luna'])
    expect(result.lease.status).toBe('active')
    expect(result.lease.capabilityFloor).toBe('balanced')
  })

  it('selects the stronger policy for high complexity + high precision', () => {
    const result = router().route(request({ complexity: 'high', precision: 'high' }))
    expect(result.ok && result.lease.policyId).toBe('coding-high')
  })

  it('is idempotent for the same taskId + subtaskId + contractHash', () => {
    const r = router()
    const first = r.route(request())
    const second = r.route(request())
    expect(first.ok && second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    expect(second.reused).toBe(true)
    expect(second.lease.leaseId).toBe(first.lease.leaseId)
    expect(r.stats().primary_selections).toBe(1)
  })

  it('rejects contractHash reuse conflicts on an active lease', () => {
    const r = router()
    expect(r.route(request()).ok).toBe(true)
    const conflict = r.route(request({ contractHash: 'hash-bbbb-0002' }))
    expect(!conflict.ok && conflict.code).toBe('lease-contract-mismatch')
  })

  it('rejects requests without a valid subtask contract', () => {
    const missing = router().route(request({ contractVersion: '' }))
    expect(!missing.ok && missing.code).toBe('invalid-subtask-contract')
    const malformed = router().route(request({ contractHash: 'x' }))
    expect(!malformed.ok && malformed.code).toBe('invalid-subtask-contract')
  })

  it('rejects runtime-invalid task metadata and confidence outside 0..1', () => {
    expect(() => router().route(request({ taskClass: 'not-a-task' as never }))).toThrow('taskClass')
    expect(() => router().route(request({ complexity: 'extreme' as never }))).toThrow('complexity')
    expect(() => router().route(request({ precision: 'urgent' as never }))).toThrow('precision')
    expect(() => router().route(request({ classificationConfidence: 1.1 }))).toThrow('classificationConfidence')
    expect(() => router().route(request({ classificationConfidence: -0.1 }))).toThrow('classificationConfidence')
  })

  it('applies uncertainty policy on low classification confidence', () => {
    const manual = router().route(request({ classificationConfidence: 0.2, uncertaintyPolicy: 'manual' }))
    expect(!manual.ok && manual.code).toBe('ambiguous-classification')

    const conservative = router().route(request({ classificationConfidence: 0.2, uncertaintyPolicy: 'conservative' }))
    // balanced floor is bumped one tier: coding-high (strong) is the conservative pick
    expect(conservative.ok && conservative.lease.policyId).toBe('coding-high')

    const dflt = router().route(request({ classificationConfidence: 0.2, uncertaintyPolicy: 'default' }))
    expect(dflt.ok && dflt.lease.policyId).toBe('coding')
  })

  it('restricts candidates to allowedModels and refuses empty intersections', () => {
    const limited = router().route(request({ allowedModels: ['token-share/gpt-5.6-luna'] }))
    expect(limited.ok && limited.lease.selectedModel).toBe('token-share/gpt-5.6-luna')

    const empty = router().route(request({ allowedModels: ['nonexistent/model'] }))
    expect(!empty.ok && empty.code).toBe('no-compatible-model')
  })

  it('honors preferredModel only inside allowedModels and declared capability', () => {
    const preferred = router().route(request({ preferredModel: 'token-share/gpt-5.6-luna' }))
    expect(preferred.ok && preferred.lease.selectedModel).toBe('token-share/gpt-5.6-luna')

    const outsideAllowed = router().route(request({
      preferredModel: 'token-share/gpt-5.6-luna',
      allowedModels: ['opencode-go/mimo-v2.5'],
    }))
    expect(!outsideAllowed.ok && outsideAllowed.code).toBe('preferred-model-not-allowed')

    const undeclared = router().route(request({ preferredModel: 'mystery/model' }))
    expect(!undeclared.ok && undeclared.code).toBe('no-compatible-model')
  })

  it('skips candidates that fail native model validation', () => {
    const r = router({ isModelAvailable: (model: string) => model !== 'opencode-go/mimo-v2.5' })
    const result = r.route(request())
    expect(result.ok && result.lease.selectedModel).toBe('token-share/gpt-5.6-luna')

    const none = router({ isModelAvailable: () => false }).route(request())
    expect(!none.ok && none.code).toBe('no-compatible-model')
  })
})

describe('SubtaskRouter retry/fallback state machine', () => {
  it('retries the same model for transient failures below the threshold', () => {
    const r = router()
    const routed = r.route(request())
    if (!routed.ok) throw new Error('route failed')
    const retry = r.reportFailure(routed.lease.leaseId, { code: 'TIMEOUT' })
    expect(retry.action).toBe('retry')
    expect(retry.action === 'retry' && retry.lease.selectedModel).toBe('opencode-go/mimo-v2.5')
    expect(retry.action === 'retry' && retry.lease.status).toBe('retrying')

    const recovered = r.reportSuccess(routed.lease.leaseId)
    expect(recovered?.status).toBe('active')
    expect(r.stats().retry_count).toBe(1)
  })

  it('falls back along the frozen candidate chain on stable failures', () => {
    const r = router()
    const routed = r.route(request())
    if (!routed.ok) throw new Error('route failed')
    const fallback = r.reportFailure(routed.lease.leaseId, { code: 'QUOTA' })
    expect(fallback.action).toBe('fallback')
    if (fallback.action !== 'fallback') return
    expect(fallback.lease.selectedModel).toBe('token-share/gpt-5.6-luna')
    expect(fallback.lease.fallbackIndex).toBe(1)
    expect(fallback.lease.taskId).toBe('task-1')
    expect(fallback.lease.subtaskId).toBe('subtask-1')
    expect(fallback.lease.contractHash).toBe('hash-aaaa-0001')

    const recovered = r.reportSuccess(routed.lease.leaseId)
    expect(recovered?.status).toBe('active')
    expect(r.stats().fallback_count).toBe(1)
    expect(r.stats().fallback_recovery_count).toBe(1)
  })

  it('falls back on the known provider-routing exhaustion without broadening invalid requests', () => {
    const r = router()
    const routed = r.route(request())
    if (!routed.ok) throw new Error('route failed')
    const fallback = r.reportFailure(routed.lease.leaseId, {
      code: 'INVALID_REQUEST',
      status: 400,
      message: 'No allowed providers are available for the selected model; provider.only permits only tencent.',
    })
    expect(fallback.action).toBe('fallback')
    expect(fallback.action === 'fallback' && fallback.lease.selectedModel).toBe('token-share/gpt-5.6-luna')

    const second = r.route(request({ taskId: 'task-2', subtaskId: 'subtask-2' }))
    if (!second.ok) throw new Error('route failed')
    expect(r.reportFailure(second.lease.leaseId, { code: 'INVALID_REQUEST', status: 400 }).action).toBe('ignored')
  })

  it('promotes repeated transient failures to fallback at the threshold', () => {
    const r = router({ transientFailureThreshold: 2 })
    const routed = r.route(request())
    if (!routed.ok) throw new Error('route failed')
    expect(r.reportFailure(routed.lease.leaseId, { status: 429 }).action).toBe('retry')
    const second = r.reportFailure(routed.lease.leaseId, { status: 429 })
    expect(second.action).toBe('fallback')
  })

  it('never downgrades capability for critical precision and ends in manual intervention', () => {
    const r = router()
    const routed = r.route(request({
      taskId: 'task-9',
      subtaskId: 'subtask-9',
      taskClass: 'research',
      complexity: 'high',
      precision: 'critical',
    }))
    if (!routed.ok) throw new Error('route failed')
    expect(routed.lease.policyId).toBe('research-critical')
    // same-capability failover is allowed even with fallbackMode none
    const failover = r.reportFailure(routed.lease.leaseId, { code: 'QUOTA' })
    expect(failover.action).toBe('fallback')
    expect(failover.action === 'fallback' && failover.lease.selectedModel).toBe('starchasing/gpt-5.6-terra')

    const exhausted = r.reportFailure(routed.lease.leaseId, { code: 'QUOTA' })
    expect(exhausted.action).toBe('failed')
    expect(exhausted.action === 'failed' && exhausted.code).toBe('manual-intervention-required')
    expect(r.getLease(routed.lease.leaseId)?.status).toBe('failed')
    expect(r.stats().manual_intervention_count).toBe(1)
  })

  it('ignores unrelated failure kinds and terminal leases', () => {
    const r = router()
    const routed = r.route(request())
    if (!routed.ok) throw new Error('route failed')
    expect(r.reportFailure(routed.lease.leaseId, { code: 'CONTEXT_WINDOW_EXCEEDED' }).action).toBe('ignored')
    r.complete(routed.lease.leaseId)
    expect(r.reportFailure(routed.lease.leaseId, { code: 'QUOTA' }).action).toBe('ignored')
    expect(r.getLease(routed.lease.leaseId)?.status).toBe('completed')
  })

  it('creates a fresh lease after a terminal lease instead of reviving it', () => {
    const r = router()
    const first = r.route(request())
    if (!first.ok) throw new Error('route failed')
    r.complete(first.lease.leaseId)
    const second = r.route(request({ contractHash: 'hash-cccc-0003' }))
    expect(second.ok && second.lease.leaseId).not.toBe(first.lease.leaseId)
    expect(second.ok && second.reused).toBe(false)
  })
})

describe('SubtaskRouter outcomes, live policy updates and telemetry', () => {
  it('links upper-layer outcomes without advancing the fallback chain', () => {
    const r = router()
    const routed = r.route(request())
    if (!routed.ok) throw new Error('route failed')
    const linked = r.reportOutcome({
      taskId: 'task-1', subtaskId: 'subtask-1', leaseId: routed.lease.leaseId,
      status: 'quality-failed', at: Date.now(),
    })
    expect(linked).toBe(true)
    const lease = r.getLease(routed.lease.leaseId)
    expect(lease?.status).toBe('active')
    expect(lease?.fallbackIndex).toBe(0)
    expect(lease?.selectedModel).toBe('opencode-go/mimo-v2.5')
    expect(r.stats().quality_failed_count).toBe(1)
  })

  it('keeps active leases frozen across live policy updates', () => {
    const r = router()
    const routed = r.route(request())
    if (!routed.ok) throw new Error('route failed')
    r.updatePolicies({
      ...policies,
      coding: { ...policies['coding']!, primary: 'brand-new/model', fallback: [] },
    })
    const fallback = r.reportFailure(routed.lease.leaseId, { code: 'QUOTA' })
    expect(fallback.action === 'fallback' && fallback.lease.selectedModel).toBe('token-share/gpt-5.6-luna')

    const fresh = r.route(request({ taskId: 'task-2', subtaskId: 'subtask-2' }))
    expect(fresh.ok && fresh.lease.selectedModel).toBe('brand-new/model')
  })

  it('emits append-only route telemetry for the full lease lifecycle', () => {
    const events: RouteTelemetryEvent[] = []
    const r = router({ onEvent: (event: RouteTelemetryEvent) => { events.push(event) } })
    const routed = r.route(request())
    if (!routed.ok) throw new Error('route failed')
    r.reportFailure(routed.lease.leaseId, { code: 'TIMEOUT' })
    r.reportFailure(routed.lease.leaseId, { code: 'QUOTA' })
    r.reportSuccess(routed.lease.leaseId)
    r.complete(routed.lease.leaseId)
    r.reportOutcome({ taskId: 'task-1', subtaskId: 'subtask-1', status: 'accepted', at: Date.now() })
    expect(events.map((event) => event.type)).toEqual([
      'route-requested', 'route-selected', 'route-retried', 'route-fallback', 'route-completed', 'route-outcome-linked',
    ])
    const selected = events.find((event) => event.type === 'route-selected')
    expect(selected?.model).toBe('opencode-go/mimo-v2.5')
    expect(selected?.policyId).toBe('coding')
    expect(selected?.contractHash).toBe('hash-aaaa-0001')
    expect(r.stats().primary_successes).toBe(0) // completed on fallback model, not primary
  })
})
