import { projectSessionReceipt } from "./receipt-projection.js";
import { stableStringify } from "./fingerprint.js";
function receiptSignature(receipt) {
    const { at: _at, occurredAt: _occurredAt, ...stable } = receipt;
    return stableStringify(stable);
}
export class Ledger {
    limit;
    entries = [];
    cooldowns = [];
    receipts = [];
    receiptKeys = new Map();
    receiptOrder = [];
    usageKeys = new Map();
    usageOrder = [];
    byTier = new Map();
    bySession = new Map();
    observedSessions = new Set();
    sessionOrder = [];
    droppedBySession = new Map();
    deduplicatedBySession = new Map();
    conflictsBySession = new Map();
    receiptSequence = 0;
    receiptDeduplicated = 0;
    receiptConflicts = 0;
    constructor(limit) {
        this.limit = limit;
    }
    resize(limit) {
        this.limit = limit;
        this.trim(this.entries);
        this.trim(this.cooldowns);
        while (this.receipts.length > this.limit) {
            const dropped = this.receipts.shift();
            if (dropped?.sessionId !== undefined)
                this.droppedBySession.set(dropped.sessionId, (this.droppedBySession.get(dropped.sessionId) ?? 0) + 1);
        }
        this.trimReceiptKeys();
        this.trimUsageKeys();
        this.pruneSessionState();
    }
    append(agentId, decision, candidateCount, reason, failureCode) {
        const entry = {
            at: Date.now(), agentId, profileId: decision.profileId, candidateIndex: decision.candidateIndex,
            candidateCount, selection: { ...decision.selection }, sourceTier: decision.sourceTier, reason,
            ...(failureCode === undefined ? {} : { failureCode }),
        };
        this.entries.push(entry);
        this.trim(this.entries);
        return entry;
    }
    appendReceipt(receipt) {
        const signature = receiptSignature(receipt);
        const previous = this.receiptKeys.get(receipt.eventId);
        if (previous !== undefined) {
            if (previous === signature) {
                this.receiptDeduplicated += 1;
                if (receipt.sessionId !== undefined)
                    this.deduplicatedBySession.set(receipt.sessionId, (this.deduplicatedBySession.get(receipt.sessionId) ?? 0) + 1);
                return 'duplicate';
            }
            this.receiptConflicts += 1;
            if (receipt.sessionId !== undefined)
                this.conflictsBySession.set(receipt.sessionId, (this.conflictsBySession.get(receipt.sessionId) ?? 0) + 1);
            return 'conflict';
        }
        this.receiptKeys.set(receipt.eventId, signature);
        this.receiptOrder.push(receipt.eventId);
        if (receipt.sessionId !== undefined)
            this.markSession(receipt.sessionId);
        this.receipts.push({ ...receipt, sequence: receipt.sequence ?? ++this.receiptSequence, ...(receipt.route === undefined ? {} : { route: { ...receipt.route } }), ...(receipt.usage === undefined ? {} : { usage: { ...receipt.usage } }) });
        while (this.receipts.length > this.limit) {
            const dropped = this.receipts.shift();
            if (dropped?.sessionId !== undefined)
                this.droppedBySession.set(dropped.sessionId, (this.droppedBySession.get(dropped.sessionId) ?? 0) + 1);
        }
        this.trimReceiptKeys();
        this.pruneSessionState();
        return 'appended';
    }
    recordCooldown(entry) {
        const recorded = { at: Date.now(), ...entry };
        this.cooldowns.push(recorded);
        this.trim(this.cooldowns);
        return recorded;
    }
    recordUsage(tier, usage, eventId, sessionId) {
        if (eventId !== undefined) {
            const result = this.rememberUsageKey(eventId, stableStringify({ tier, usage }));
            if (result !== 'appended') {
                if (result === 'duplicate') {
                    this.receiptDeduplicated += 1;
                    if (sessionId !== undefined)
                        this.deduplicatedBySession.set(sessionId, (this.deduplicatedBySession.get(sessionId) ?? 0) + 1);
                }
                else {
                    this.receiptConflicts += 1;
                    if (sessionId !== undefined)
                        this.conflictsBySession.set(sessionId, (this.conflictsBySession.get(sessionId) ?? 0) + 1);
                }
                return false;
            }
        }
        const previous = this.byTier.get(tier) ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 };
        const next = {
            inputTokens: previous.inputTokens + (usage.inputTokens ?? 0),
            outputTokens: previous.outputTokens + (usage.outputTokens ?? 0),
            cacheReadTokens: previous.cacheReadTokens + (usage.cacheReadTokens ?? 0),
            cacheWriteTokens: previous.cacheWriteTokens + (usage.cacheWriteTokens ?? 0),
            reasoningTokens: previous.reasoningTokens + (usage.reasoningTokens ?? 0),
        };
        this.byTier.set(tier, next);
        if (sessionId !== undefined) {
            this.markSession(sessionId);
            const session = this.bySession.get(sessionId) ?? new Map();
            const sessionPrevious = session.get(tier) ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 };
            session.set(tier, {
                inputTokens: sessionPrevious.inputTokens + (usage.inputTokens ?? 0),
                outputTokens: sessionPrevious.outputTokens + (usage.outputTokens ?? 0),
                cacheReadTokens: sessionPrevious.cacheReadTokens + (usage.cacheReadTokens ?? 0),
                cacheWriteTokens: sessionPrevious.cacheWriteTokens + (usage.cacheWriteTokens ?? 0),
                reasoningTokens: sessionPrevious.reasoningTokens + (usage.reasoningTokens ?? 0),
            });
            this.bySession.set(sessionId, session);
        }
        return true;
    }
    snapshot() {
        return {
            entries: this.entries.map((entry) => ({ ...entry, selection: { ...entry.selection } })),
            cooldowns: this.cooldowns.map((entry) => ({ ...entry })),
            byTier: Object.fromEntries([...this.byTier].map(([tier, totals]) => [tier, { ...totals }])),
            receipts: {
                receipts: this.receipts.map((receipt) => ({ ...receipt, ...(receipt.usage === undefined ? {} : { usage: { ...receipt.usage } }) })),
                deduplicated: this.receiptDeduplicated,
                conflicts: this.receiptConflicts,
            },
        };
    }
    snapshotForSession(sessionId) {
        const sessionUsage = this.bySession.get(sessionId);
        return projectSessionReceipt({
            sessionId,
            receipts: this.receipts,
            usageByTier: Object.fromEntries([...sessionUsage ?? new Map()].map(([tier, totals]) => [tier, { ...totals }])),
            droppedReceipts: this.droppedBySession.get(sessionId) ?? 0,
            deduplicated: this.deduplicatedBySession.get(sessionId) ?? 0,
            conflicts: this.conflictsBySession.get(sessionId) ?? 0,
            observed: this.observedSessions.has(sessionId),
        });
    }
    rememberUsageKey(key, signature) {
        const previous = this.usageKeys.get(key);
        if (previous !== undefined)
            return previous === signature ? 'duplicate' : 'conflict';
        this.usageKeys.set(key, signature);
        this.usageOrder.push(key);
        this.trimUsageKeys();
        return 'appended';
    }
    trimUsageKeys() {
        while (this.usageOrder.length > this.limit) {
            const oldest = this.usageOrder.shift();
            if (oldest !== undefined)
                this.usageKeys.delete(oldest);
        }
    }
    trimReceiptKeys() {
        while (this.receiptOrder.length > this.limit) {
            const oldest = this.receiptOrder.shift();
            if (oldest !== undefined)
                this.receiptKeys.delete(oldest);
        }
        const retained = new Set(this.receiptKeys.keys());
        while (this.receipts.length > 0 && !retained.has(this.receipts[0].eventId))
            this.receipts.shift();
    }
    markSession(sessionId) {
        if (this.observedSessions.has(sessionId))
            return;
        this.observedSessions.add(sessionId);
        this.sessionOrder.push(sessionId);
        while (this.sessionOrder.length > this.limit) {
            const oldest = this.sessionOrder.shift();
            if (oldest === undefined)
                break;
            this.observedSessions.delete(oldest);
            this.bySession.delete(oldest);
            this.droppedBySession.delete(oldest);
            this.deduplicatedBySession.delete(oldest);
            this.conflictsBySession.delete(oldest);
        }
    }
    pruneSessionState() {
        const retained = new Set(this.receipts.flatMap((receipt) => receipt.sessionId === undefined ? [] : [receipt.sessionId]));
        for (const sessionId of [...this.observedSessions]) {
            if (retained.has(sessionId))
                continue;
            this.observedSessions.delete(sessionId);
            this.bySession.delete(sessionId);
            this.droppedBySession.delete(sessionId);
            this.deduplicatedBySession.delete(sessionId);
            this.conflictsBySession.delete(sessionId);
        }
    }
    trim(entries) {
        if (entries.length > this.limit)
            entries.splice(0, entries.length - this.limit);
    }
}
//# sourceMappingURL=ledger.js.map