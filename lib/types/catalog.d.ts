import type { RouteTarget } from './types.ts';
/** Minimal structural DSH LLM surface; keeps native provider ownership in DSH. */
export interface NativeLlm {
    listProviders(): Array<{
        id: string;
    }>;
    resolveModelInfo(provider: string, model: string, signal?: AbortSignal): Promise<unknown>;
    resolveCallConfig(config: {
        provider: string;
        model: string;
        reasoningEffort?: unknown;
    }, signal?: AbortSignal): Promise<{
        provider: string;
        model: string;
        reasoningEffort?: string;
    }>;
}
export declare function resolveTarget(llm: NativeLlm, target: RouteTarget, signal?: AbortSignal): Promise<RouteTarget>;
//# sourceMappingURL=catalog.d.ts.map