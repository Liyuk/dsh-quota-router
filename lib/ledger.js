export class Ledger {
    limit;
    entries = [];
    byTier = new Map();
    constructor(limit) {
        this.limit = limit;
    }
    append(agentId, decision, candidateCount, reason, failureCode) {
        const entry = {
            at: Date.now(), agentId, profileId: decision.profileId, candidateIndex: decision.candidateIndex,
            candidateCount, selection: { ...decision.selection }, sourceTier: decision.sourceTier, reason,
            ...(failureCode === undefined ? {} : { failureCode }),
        };
        this.entries.push(entry);
        if (this.entries.length > this.limit)
            this.entries.splice(0, this.entries.length - this.limit);
        return entry;
    }
    recordUsage(tier, usage) {
        const previous = this.byTier.get(tier) ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 };
        this.byTier.set(tier, {
            inputTokens: previous.inputTokens + (usage.inputTokens ?? 0),
            outputTokens: previous.outputTokens + (usage.outputTokens ?? 0),
            cacheReadTokens: previous.cacheReadTokens + (usage.cacheReadTokens ?? 0),
            cacheWriteTokens: previous.cacheWriteTokens + (usage.cacheWriteTokens ?? 0),
            reasoningTokens: previous.reasoningTokens + (usage.reasoningTokens ?? 0),
        });
    }
    snapshot() {
        return { entries: this.entries.map((entry) => ({ ...entry, selection: { ...entry.selection } })), byTier: Object.fromEntries(this.byTier) };
    }
}
//# sourceMappingURL=ledger.js.map