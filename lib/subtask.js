import { QuotaRouterError } from "./errors.js";
import { classifyFailure } from "./router.js";
const CAPABILITY_TIERS = ['economy', 'balanced', 'strong', 'critical'];
const FALLBACK_MODES = ['auto', 'manual', 'none'];
const TASK_CLASSES = ['default', 'simple', 'coding', 'planning', 'analysis', 'research', 'writing', 'review'];
const COMPLEXITIES = ['low', 'medium', 'high'];
const PRECISIONS = ['normal', 'high', 'critical'];
/** Contract identity must be replayable; a bare placeholder is rejected. */
const CONTRACT_HASH_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{7,}$/;
const LOW_CONFIDENCE_THRESHOLD = 0.5;
function tierIndex(tier) {
    return CAPABILITY_TIERS.indexOf(tier);
}
function nonEmpty(value) {
    return typeof value === 'string' && value.trim().length > 0;
}
export function resolveModelPolicies(raw) {
    return Object.entries(raw).map(([policyId, policy]) => {
        const path = `modelPolicies.${policyId}`;
        if (!nonEmpty(policyId))
            throw new QuotaRouterError('CONFIG', 'modelPolicies keys must not be empty');
        if (!TASK_CLASSES.includes(policy.taskClass))
            throw new QuotaRouterError('CONFIG', `${path}.taskClass must be one of ${TASK_CLASSES.join(', ')}`);
        if (!COMPLEXITIES.includes(policy.complexity))
            throw new QuotaRouterError('CONFIG', `${path}.complexity must be one of ${COMPLEXITIES.join(', ')}`);
        if (!PRECISIONS.includes(policy.precision))
            throw new QuotaRouterError('CONFIG', `${path}.precision must be one of ${PRECISIONS.join(', ')}`);
        if (!CAPABILITY_TIERS.includes(policy.capabilityFloor))
            throw new QuotaRouterError('CONFIG', `${path}.capabilityFloor must be one of ${CAPABILITY_TIERS.join(', ')}`);
        if (!nonEmpty(policy.primary))
            throw new QuotaRouterError('CONFIG', `${path}.primary must not be empty`);
        const fallbackMode = policy.fallbackMode ?? 'auto';
        if (!FALLBACK_MODES.includes(fallbackMode))
            throw new QuotaRouterError('CONFIG', `${path}.fallbackMode must be one of ${FALLBACK_MODES.join(', ')}`);
        const fallback = (policy.fallback ?? []).map((model) => model.trim());
        if (fallback.some((model) => model.length === 0))
            throw new QuotaRouterError('CONFIG', `${path}.fallback must not contain empty models`);
        return {
            policyId,
            taskClass: policy.taskClass,
            complexity: policy.complexity,
            precision: policy.precision,
            capabilityFloor: policy.capabilityFloor,
            candidates: [policy.primary.trim(), ...fallback],
            fallbackMode,
            ...(policy.policyVersion === undefined ? {} : { policyVersion: policy.policyVersion }),
        };
    });
}
export class SubtaskRouter {
    policies;
    leases = new Map();
    activeBySubtask = new Map();
    transientFailures = new Map();
    threshold;
    isModelAvailable;
    onEvent;
    now;
    leaseSequence = 0;
    eventSequence = 0;
    counters = {
        route_requests: 0,
        primary_selections: 0,
        primary_successes: 0,
        retry_count: 0,
        fallback_count: 0,
        fallback_recovery_count: 0,
        no_compatible_model_count: 0,
        manual_intervention_count: 0,
        quality_failed_count: 0,
    };
    constructor(options) {
        this.policies = resolveModelPolicies(options.policies);
        const threshold = options.transientFailureThreshold ?? 2;
        if (!Number.isSafeInteger(threshold) || threshold < 1)
            throw new QuotaRouterError('CONFIG', 'transientFailureThreshold must be a positive integer');
        this.threshold = threshold;
        this.isModelAvailable = options.isModelAvailable ?? (() => true);
        this.onEvent = options.onEvent;
        this.now = options.now ?? Date.now;
    }
    /** Live policy updates apply to new leases only; active leases stay frozen. */
    updatePolicies(raw) {
        this.policies = resolveModelPolicies(raw);
    }
    route(request) {
        if (!TASK_CLASSES.includes(request.taskClass))
            throw new QuotaRouterError('REQUEST', `taskClass must be one of ${TASK_CLASSES.join(', ')}`);
        if (!COMPLEXITIES.includes(request.complexity))
            throw new QuotaRouterError('REQUEST', `complexity must be one of ${COMPLEXITIES.join(', ')}`);
        if (!PRECISIONS.includes(request.precision))
            throw new QuotaRouterError('REQUEST', `precision must be one of ${PRECISIONS.join(', ')}`);
        if (request.classificationConfidence !== undefined && (!Number.isFinite(request.classificationConfidence) || request.classificationConfidence < 0 || request.classificationConfidence > 1)) {
            throw new QuotaRouterError('REQUEST', 'classificationConfidence must be between 0 and 1');
        }
        if (request.uncertaintyPolicy !== undefined && !['conservative', 'manual', 'default'].includes(request.uncertaintyPolicy)) {
            throw new QuotaRouterError('REQUEST', 'uncertaintyPolicy must be conservative, manual or default');
        }
        if (request.fallbackMode !== undefined && !FALLBACK_MODES.includes(request.fallbackMode)) {
            throw new QuotaRouterError('REQUEST', `fallbackMode must be one of ${FALLBACK_MODES.join(', ')}`);
        }
        this.counters.route_requests += 1;
        this.emit({ type: 'route-requested', ...this.requestFields(request) });
        if (!nonEmpty(request.taskId) || !nonEmpty(request.subtaskId)) {
            return this.reject(request, 'invalid-subtask-contract', 'taskId and subtaskId are required');
        }
        if (!nonEmpty(request.contractVersion) || !CONTRACT_HASH_PATTERN.test(request.contractHash ?? '')) {
            return this.reject(request, 'invalid-subtask-contract', 'contractVersion and a well-formed contractHash are required');
        }
        const subtaskKey = JSON.stringify([request.taskId, request.subtaskId]);
        const activeLeaseId = this.activeBySubtask.get(subtaskKey);
        const active = activeLeaseId === undefined ? undefined : this.leases.get(activeLeaseId);
        if (active !== undefined && !isTerminal(active.status)) {
            if (active.contractVersion !== request.contractVersion || active.contractHash !== request.contractHash) {
                return this.reject(request, 'lease-contract-mismatch', 'an active lease exists for this subtask under a different contract');
            }
            return { ok: true, lease: { ...active, fallbackModels: [...active.fallbackModels] }, reused: true };
        }
        const confidence = request.classificationConfidence;
        const lowConfidence = confidence !== undefined && confidence < LOW_CONFIDENCE_THRESHOLD;
        if (lowConfidence && (request.uncertaintyPolicy ?? 'default') === 'manual') {
            return this.reject(request, 'ambiguous-classification', 'classification confidence is low and the uncertainty policy requires manual confirmation');
        }
        let policy = this.matchPolicy(request);
        if (policy === undefined) {
            this.counters.no_compatible_model_count += 1;
            return this.reject(request, 'no-compatible-model', 'no published policy matches this task classification');
        }
        if (lowConfidence && request.uncertaintyPolicy === 'conservative') {
            policy = this.conservativeUpgrade(policy) ?? policy;
        }
        const allowed = request.allowedModels;
        let candidates = policy.candidates.filter((model) => allowed === undefined || allowed.includes(model));
        candidates = candidates.filter((model) => this.isModelAvailable(model));
        if (request.preferredModel !== undefined) {
            if (allowed !== undefined && !allowed.includes(request.preferredModel)) {
                return this.reject(request, 'preferred-model-not-allowed', 'preferredModel is outside the caller allowedModels set');
            }
            if (!policy.candidates.includes(request.preferredModel) || !this.isModelAvailable(request.preferredModel)) {
                this.counters.no_compatible_model_count += 1;
                return this.reject(request, 'no-compatible-model', 'preferredModel is not a declared, validated candidate of the selected policy');
            }
            candidates = [request.preferredModel, ...candidates.filter((model) => model !== request.preferredModel)];
        }
        const selected = candidates[0];
        if (selected === undefined) {
            this.counters.no_compatible_model_count += 1;
            return this.reject(request, 'no-compatible-model', 'policy candidates, allowedModels and native validation have an empty intersection');
        }
        const at = this.now();
        this.leaseSequence += 1;
        const lease = {
            leaseId: `lease-${this.leaseSequence}`,
            taskId: request.taskId,
            subtaskId: request.subtaskId,
            policyId: policy.policyId,
            ...(request.policyVersion ?? policy.policyVersion) === undefined ? {} : { policyVersion: request.policyVersion ?? policy.policyVersion },
            selectedModel: selected,
            fallbackModels: candidates.slice(1),
            fallbackIndex: 0,
            contractVersion: request.contractVersion,
            contractHash: request.contractHash,
            capabilityFloor: policy.capabilityFloor,
            fallbackMode: request.fallbackMode ?? policy.fallbackMode,
            status: 'active',
            createdAt: at,
            updatedAt: at,
        };
        this.leases.set(lease.leaseId, lease);
        this.activeBySubtask.set(subtaskKey, lease.leaseId);
        this.counters.primary_selections += 1;
        this.emit({
            type: 'route-selected',
            ...this.requestFields(request),
            leaseId: lease.leaseId,
            policyId: policy.policyId,
            model: selected,
            candidateIndex: 0,
            reason: 'initial',
        });
        return { ok: true, lease: { ...lease, fallbackModels: [...lease.fallbackModels] }, reused: false };
    }
    reportFailure(leaseId, failure) {
        const lease = this.leases.get(leaseId);
        if (lease === undefined || isTerminal(lease.status))
            return { action: 'ignored' };
        const kind = classifyFailure(failure);
        if (kind === 'other')
            return { action: 'ignored' };
        if (kind === 'transient') {
            const failures = (this.transientFailures.get(leaseId) ?? 0) + 1;
            if (failures < this.threshold) {
                this.transientFailures.set(leaseId, failures);
                lease.status = 'retrying';
                lease.updatedAt = this.now();
                this.counters.retry_count += 1;
                this.emit({ type: 'route-retried', ...this.leaseFields(lease), reason: 'retry', ...(failure.code === undefined ? {} : { failureCode: failure.code }) });
                return { action: 'retry', lease: this.snapshot(lease) };
            }
            this.transientFailures.delete(leaseId);
        }
        const nextIndex = lease.fallbackIndex + 1;
        const nextModel = lease.fallbackModels[nextIndex - 1];
        const critical = lease.capabilityFloor === 'critical';
        const canAdvance = nextModel !== undefined && (lease.fallbackMode === 'auto' || critical);
        if (!canAdvance) {
            lease.status = 'failed';
            lease.updatedAt = this.now();
            const code = critical || lease.fallbackMode !== 'auto' ? 'manual-intervention-required' : 'candidates-exhausted';
            if (code === 'manual-intervention-required')
                this.counters.manual_intervention_count += 1;
            this.emit({ type: 'route-failed', ...this.leaseFields(lease), reason: code, ...(failure.code === undefined ? {} : { failureCode: failure.code }) });
            return { action: 'failed', code };
        }
        lease.fallbackIndex = nextIndex;
        lease.selectedModel = nextModel;
        this.transientFailures.delete(leaseId);
        lease.status = 'fallback';
        lease.updatedAt = this.now();
        this.counters.fallback_count += 1;
        this.emit({
            type: 'route-fallback',
            ...this.leaseFields(lease),
            candidateIndex: nextIndex,
            reason: 'fallback',
            ...(failure.code === undefined ? {} : { failureCode: failure.code }),
        });
        return { action: 'fallback', lease: this.snapshot(lease) };
    }
    reportSuccess(leaseId) {
        const lease = this.leases.get(leaseId);
        if (lease === undefined || isTerminal(lease.status))
            return lease === undefined ? undefined : this.snapshot(lease);
        if (lease.status === 'fallback')
            this.counters.fallback_recovery_count += 1;
        if (lease.status !== 'active') {
            lease.status = 'active';
            lease.updatedAt = this.now();
        }
        this.transientFailures.delete(leaseId);
        return this.snapshot(lease);
    }
    complete(leaseId) {
        const lease = this.leases.get(leaseId);
        if (lease === undefined)
            return undefined;
        if (!isTerminal(lease.status)) {
            lease.status = 'completed';
            lease.updatedAt = this.now();
            if (lease.fallbackIndex === 0)
                this.counters.primary_successes += 1;
            this.emit({ type: 'route-completed', ...this.leaseFields(lease), reason: 'complete' });
        }
        return this.snapshot(lease);
    }
    reportOutcome(outcome) {
        const lease = outcome.leaseId !== undefined
            ? this.leases.get(outcome.leaseId)
            : this.leases.get(this.activeBySubtask.get(JSON.stringify([outcome.taskId, outcome.subtaskId])) ?? '');
        if (lease === undefined || lease.taskId !== outcome.taskId || lease.subtaskId !== outcome.subtaskId)
            return false;
        if (outcome.status === 'quality-failed')
            this.counters.quality_failed_count += 1;
        this.emit({ type: 'route-outcome-linked', ...this.leaseFields(lease), outcome: outcome.status, ...(outcome.reason === undefined ? {} : { reason: outcome.reason }) });
        return true;
    }
    getLease(leaseId) {
        const lease = this.leases.get(leaseId);
        return lease === undefined ? undefined : this.snapshot(lease);
    }
    stats() {
        return { ...this.counters };
    }
    matchPolicy(request) {
        const exact = this.policies.find((policy) => policy.taskClass === request.taskClass && policy.complexity === request.complexity && policy.precision === request.precision);
        if (exact !== undefined)
            return exact;
        const sameClass = this.policies.find((policy) => policy.taskClass === request.taskClass);
        if (sameClass !== undefined)
            return sameClass;
        return this.policies.find((policy) => policy.policyId === 'default' || policy.taskClass === 'default');
    }
    conservativeUpgrade(base) {
        const floor = tierIndex(base.capabilityFloor);
        return this.policies
            .filter((policy) => policy.taskClass === base.taskClass && tierIndex(policy.capabilityFloor) > floor)
            .sort((a, b) => tierIndex(a.capabilityFloor) - tierIndex(b.capabilityFloor))[0];
    }
    reject(request, code, message) {
        this.emit({ type: 'route-failed', ...this.requestFields(request), reason: code });
        return { ok: false, code, message };
    }
    requestFields(request) {
        return {
            taskId: request.taskId,
            subtaskId: request.subtaskId,
            contractVersion: request.contractVersion,
            contractHash: request.contractHash,
            taskClass: request.taskClass,
            complexity: request.complexity,
            precision: request.precision,
            ...(request.classificationConfidence === undefined ? {} : { classificationConfidence: request.classificationConfidence }),
            ...(request.classificationSource === undefined ? {} : { classificationSource: request.classificationSource }),
        };
    }
    leaseFields(lease) {
        return {
            taskId: lease.taskId,
            subtaskId: lease.subtaskId,
            leaseId: lease.leaseId,
            policyId: lease.policyId,
            ...(lease.policyVersion === undefined ? {} : { policyVersion: lease.policyVersion }),
            contractVersion: lease.contractVersion,
            contractHash: lease.contractHash,
            model: lease.selectedModel,
            candidateIndex: lease.fallbackIndex,
        };
    }
    snapshot(lease) {
        return { ...lease, fallbackModels: [...lease.fallbackModels] };
    }
    emit(fields) {
        if (this.onEvent === undefined)
            return;
        this.eventSequence += 1;
        this.onEvent({ eventId: `route-event-${this.eventSequence}`, at: this.now(), ...fields });
    }
}
function isTerminal(status) {
    return status === 'completed' || status === 'failed';
}
//# sourceMappingURL=subtask.js.map