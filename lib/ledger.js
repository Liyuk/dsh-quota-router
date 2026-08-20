export class Ledger {
    limit;
    entries = [];
    cooldowns = [];
    byTier = new Map();
    constructor(limit) {
        this.limit = limit;
    }
    resize(limit) {
        this.limit = limit;
        this.trim(this.entries);
        this.trim(this.cooldowns);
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
    recordCooldown(entry) {
        const recorded = { at: Date.now(), ...entry };
        this.cooldowns.push(recorded);
        this.trim(this.cooldowns);
        return recorded;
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
        return {
            entries: this.entries.map((entry) => ({ ...entry, selection: { ...entry.selection } })),
            cooldowns: this.cooldowns.map((entry) => ({ ...entry })),
            byTier: Object.fromEntries([...this.byTier].map(([tier, totals]) => [tier, { ...totals }])),
        };
    }
    trim(entries) {
        if (entries.length > this.limit)
            entries.splice(0, entries.length - this.limit);
    }
}
//# sourceMappingURL=ledger.js.map