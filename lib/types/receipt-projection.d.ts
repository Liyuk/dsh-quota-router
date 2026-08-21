import type { RouteReceipt, SessionReceiptSnapshot, UsageTotals } from './types.ts';
type ProjectionInput = {
    sessionId: string;
    receipts: readonly RouteReceipt[];
    usageByTier: Record<string, UsageTotals>;
    droppedReceipts: number;
    deduplicated: number;
    conflicts: number;
    observed?: boolean;
};
export declare function projectSessionReceipt(input: ProjectionInput): SessionReceiptSnapshot;
export {};
//# sourceMappingURL=receipt-projection.d.ts.map