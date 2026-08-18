import type { Context } from '@deepseek-ai/cordis';
import { Config } from './config.ts';
export declare const name = "@liyuk/dsh-quota-router";
export declare const QUOTA_ROUTER_SETTINGS_NAMESPACE: import("@deepseek-ai/dsh-settings").SettingsNamespace;
export { Config };
export declare const inject: string[];
/**
 * Multi-source candidate-chain policy for DSH. It deliberately owns no
 * provider/credential/retry adapter; it only chooses among DSH-native routes.
 */
export declare function apply(ctx: Context, rawConfig?: {}): () => void;
//# sourceMappingURL=index.d.ts.map