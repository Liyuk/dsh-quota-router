import { SettingsConflictError } from '@deepseek-ai/dsh-settings';
import { QUOTA_ROUTER_NAMESPACE, QUOTA_ROUTER_RECEIPTS_ROUTE, QUOTA_ROUTER_SETTINGS_ROUTE } from "./shared.js";
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function json(res, status, body) {
    const bytes = Buffer.from(JSON.stringify(body));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.writeHead(status);
    res.end(bytes);
}
function reject(res, status, code, message) {
    json(res, status, { ok: false, error: { code, message } });
}
function sameOrigin(req) {
    const fetchSite = req.headers['sec-fetch-site'];
    if (fetchSite === 'cross-site')
        return false;
    const origin = req.headers.origin;
    if (origin === undefined) {
        const address = req.socket.remoteAddress;
        return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
    }
    const host = req.headers.host;
    if (host === undefined)
        return false;
    try {
        const url = new URL(origin);
        return (url.protocol === 'http:' || url.protocol === 'https:') && url.host === host;
    }
    catch {
        return false;
    }
}
async function readBody(req) {
    if (req.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
        throw new TypeError('Content-Type must be application/json');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += part.length;
        if (size > 512 * 1024)
            throw new RangeError('request body is too large');
        chunks.push(part);
    }
    if (chunks.length === 0)
        throw new TypeError('request body is empty');
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function parseSave(value) {
    if (!isRecord(value) || value.action !== 'save' || !isRecord(value.value)) {
        throw new TypeError('save requires action, expectedRevision, and value');
    }
    const revision = value.expectedRevision;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
        throw new TypeError('save.expectedRevision must be a non-negative integer');
    }
    return { action: 'save', expectedRevision: revision, value: value.value };
}
export class QuotaRouterWebBackend {
    ctx;
    receipts;
    constructor(ctx, receipts) {
        this.ctx = ctx;
        this.receipts = receipts;
    }
    snapshot() {
        const descriptor = this.ctx.settings.describe().find((entry) => String(entry.ns) === QUOTA_ROUTER_NAMESPACE);
        if (descriptor === undefined)
            throw new Error('quota-router settings are not registered');
        if (!isRecord(descriptor.value))
            throw new Error('quota-router settings are unavailable');
        return {
            namespace: QUOTA_ROUTER_NAMESPACE,
            value: descriptor.value,
            ...(descriptor.base === undefined ? {} : { base: descriptor.base }),
            ...(descriptor.user === undefined ? {} : { user: descriptor.user }),
            revision: descriptor.revision,
            writable: this.ctx.settings.writable,
        };
    }
    async handle(req, res) {
        if (req.method === 'GET') {
            try {
                json(res, 200, { ok: true, value: this.snapshot() });
            }
            catch {
                reject(res, 503, 'settings-unavailable', 'Quota Router settings are unavailable');
            }
            return;
        }
        if (req.method !== 'POST') {
            res.setHeader('Allow', 'GET, POST');
            reject(res, 405, 'method-not-allowed', 'Use GET or POST');
            return;
        }
        if (!sameOrigin(req)) {
            reject(res, 403, 'origin-rejected', 'The request must originate from this DSH Web application');
            return;
        }
        let request;
        try {
            request = parseSave(await readBody(req));
        }
        catch (error) {
            reject(res, error instanceof RangeError ? 413 : 400, 'invalid-request', error instanceof Error ? error.message : 'Invalid settings request');
            return;
        }
        try {
            if (!this.ctx.settings.writable)
                throw new Error('settings provider is read-only');
            await this.ctx.settings.replace(this.ctx.settings.describe().find((entry) => String(entry.ns) === QUOTA_ROUTER_NAMESPACE)?.ns, request.value, request.expectedRevision);
            json(res, 200, { ok: true, value: this.snapshot() });
        }
        catch (error) {
            const conflict = error instanceof SettingsConflictError;
            reject(res, conflict ? 409 : 400, conflict ? 'settings-conflict' : 'settings-rejected', conflict ? 'Settings changed; reload and retry' : 'Settings were rejected');
        }
    }
    async handleReceipts(req, res) {
        if (req.method !== 'GET') {
            res.setHeader('Allow', 'GET');
            reject(res, 405, 'method-not-allowed', 'Use GET');
            return;
        }
        if (!sameOrigin(req)) {
            reject(res, 403, 'origin-rejected', 'The request must originate from this DSH Web application');
            return;
        }
        if (this.receipts === undefined) {
            reject(res, 503, 'receipts-unavailable', 'Route receipts are unavailable');
            return;
        }
        const sessionId = new URL(req.url ?? '/', 'http://quota-router.local').searchParams.get('sessionId');
        if (sessionId === null || sessionId.trim() === '' || sessionId.length > 256) {
            reject(res, 400, 'invalid-session', 'A valid sessionId is required');
            return;
        }
        try {
            json(res, 200, { ok: true, value: this.receipts(sessionId) });
        }
        catch {
            reject(res, 503, 'receipts-unavailable', 'Route receipts are unavailable');
        }
    }
}
export function installQuotaRouterWeb(ctx, receipts) {
    const backend = new QuotaRouterWebBackend(ctx, receipts);
    ctx.inject(['webServer'], (webCtx) => {
        webCtx.effect(() => {
            const disposeSettings = webCtx.webServer.register({ kind: 'exact', path: QUOTA_ROUTER_SETTINGS_ROUTE, handler: (req, res) => backend.handle(req, res) });
            const disposeReceipts = webCtx.webServer.register({ kind: 'exact', path: QUOTA_ROUTER_RECEIPTS_ROUTE, handler: (req, res) => backend.handleReceipts(req, res) });
            return () => { disposeSettings(); disposeReceipts(); };
        }, 'dsh-quota-router: settings and receipts routes');
    });
}
//# sourceMappingURL=web.js.map