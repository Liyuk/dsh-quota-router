import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
export class BudgetTracker {
    limits;
    action;
    timezone;
    persistencePath;
    onError;
    formatter;
    bySource = new Map();
    byTier = new Map();
    dirEnsured = false;
    writeQueue = Promise.resolve();
    constructor(options = {}) {
        this.limits = { ...(options.limits ?? {}) };
        this.action = options.action ?? 'block';
        this.timezone = options.timezone ?? 'UTC';
        this.persistencePath = options.persistencePath;
        this.onError = options.onError;
        this.formatter = new Intl.DateTimeFormat('en-US', {
            timeZone: this.timezone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        });
    }
    dayKey(nowMs) {
        const parts = this.formatter.formatToParts(new Date(nowMs));
        let year = '';
        let month = '';
        let day = '';
        for (const part of parts) {
            switch (part.type) {
                case 'year':
                    year = part.value;
                    break;
                case 'month':
                    month = part.value;
                    break;
                case 'day':
                    day = part.value;
                    break;
            }
        }
        return `${year}-${month}-${day}`;
    }
    addToDay(day, sourceId, tier, tokens) {
        let sourceMap = this.bySource.get(day);
        if (sourceMap === undefined) {
            sourceMap = new Map();
            this.bySource.set(day, sourceMap);
        }
        sourceMap.set(sourceId, (sourceMap.get(sourceId) ?? 0) + tokens);
        let tierMap = this.byTier.get(day);
        if (tierMap === undefined) {
            tierMap = new Map();
            this.byTier.set(day, tierMap);
        }
        tierMap.set(tier, (tierMap.get(tier) ?? 0) + tokens);
        if (this.bySource.size > 7) {
            for (const existingDay of this.bySource.keys()) {
                if (existingDay < day) {
                    this.bySource.delete(existingDay);
                    this.byTier.delete(existingDay);
                }
            }
        }
    }
    record(sourceId, tier, tokens, now = Date.now()) {
        if (!Number.isFinite(tokens) || tokens <= 0)
            return;
        const day = this.dayKey(now);
        this.addToDay(day, sourceId, tier, tokens);
        if (this.persistencePath !== undefined) {
            const entry = { day, sourceId, tier, tokens, at: now };
            const line = `${JSON.stringify(entry)}\n`;
            const targetPath = this.persistencePath;
            this.writeQueue = this.writeQueue
                .then(async () => {
                if (!this.dirEnsured) {
                    await mkdir(dirname(targetPath), { recursive: true });
                    this.dirEnsured = true;
                }
                await appendFile(targetPath, line, 'utf8');
            })
                .catch((error) => {
                this.onError?.(error);
            });
        }
    }
    check(candidate, now = Date.now()) {
        const day = this.dayKey(now);
        const sourceLimit = this.limits[candidate.sourceId];
        if (sourceLimit !== undefined) {
            const sourceUsed = this.bySource.get(day)?.get(candidate.sourceId) ?? 0;
            if (sourceUsed >= sourceLimit) {
                return {
                    exceeded: true,
                    key: candidate.sourceId,
                    used: sourceUsed,
                    limit: sourceLimit,
                };
            }
        }
        const tierLimit = this.limits[candidate.sourceTier];
        if (tierLimit !== undefined) {
            const tierUsed = this.byTier.get(day)?.get(candidate.sourceTier) ?? 0;
            if (tierUsed >= tierLimit) {
                return {
                    exceeded: true,
                    key: candidate.sourceTier,
                    used: tierUsed,
                    limit: tierLimit,
                };
            }
        }
        return { exceeded: false };
    }
    snapshot(now = Date.now()) {
        const day = this.dayKey(now);
        return {
            day,
            timezone: this.timezone,
            action: this.action,
            bySource: Object.fromEntries(this.bySource.get(day) ?? []),
            byTier: Object.fromEntries(this.byTier.get(day) ?? []),
            limits: { ...this.limits },
        };
    }
    async hydrate(now = Date.now()) {
        if (this.persistencePath === undefined)
            return;
        let content;
        try {
            content = await readFile(this.persistencePath, 'utf8');
        }
        catch (error) {
            if (error?.code === 'ENOENT')
                return;
            this.onError?.(error);
            return;
        }
        const today = this.dayKey(now);
        for (const line of content.split('\n')) {
            const trimmed = line.trim();
            if (trimmed.length === 0)
                continue;
            try {
                const parsed = JSON.parse(trimmed);
                if (parsed !== null &&
                    typeof parsed === 'object' &&
                    parsed.day === today &&
                    typeof parsed.sourceId === 'string' &&
                    typeof parsed.tier === 'string' &&
                    typeof parsed.tokens === 'number' &&
                    Number.isFinite(parsed.tokens) &&
                    parsed.tokens > 0) {
                    this.addToDay(today, parsed.sourceId, parsed.tier, parsed.tokens);
                }
            }
            catch {
                // Ignore malformed JSONL lines gracefully.
            }
        }
    }
    async flush() {
        await this.writeQueue;
    }
}
//# sourceMappingURL=budget.js.map