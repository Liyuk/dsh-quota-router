import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Context } from '@deepseek-ai/cordis';
export declare class QuotaRouterWebBackend {
    private readonly ctx;
    constructor(ctx: Context);
    private snapshot;
    handle(req: IncomingMessage, res: ServerResponse): Promise<void>;
}
export declare function installQuotaRouterWeb(ctx: Context): void;
//# sourceMappingURL=web.d.ts.map