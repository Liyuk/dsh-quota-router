import { type JSX } from 'react';
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client';
import { type SessionReceiptStore } from './receipt-store';
type RouteReceiptViewProps = ConvViewProps & {
    store?: SessionReceiptStore;
};
declare function RouteReceiptView({ sessionId, store: injected }: RouteReceiptViewProps): JSX.Element;
export { RouteReceiptView };
//# sourceMappingURL=RouteReceiptView.d.ts.map