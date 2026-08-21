import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Context } from '@deepseek-ai/cordis';
import type { SessionReceiptSnapshot } from './types.ts';
type ReceiptSnapshotReader = (sessionId: string) => SessionReceiptSnapshot;
export declare class QuotaRouterWebBackend {
    private readonly ctx;
    private readonly receipts?;
    constructor(ctx: Context, receipts?: ReceiptSnapshotReader | undefined);
    private snapshot;
    handle(req: IncomingMessage, res: ServerResponse): Promise<void>;
    handleReceipts(req: IncomingMessage, res: ServerResponse): Promise<void>;
}
export declare function installQuotaRouterWeb(ctx: Context, receipts?: ReceiptSnapshotReader): void;
export {};
//# sourceMappingURL=web.d.ts.map