import { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { QuotaRouterError } from "./errors.js";
export async function resolveTarget(llm, target, signal) {
    if (!llm.listProviders().some((provider) => provider.id === target.provider)) {
        throw new QuotaRouterError('ROUTE_PROVIDER_INACTIVE', `provider "${target.provider}" is not active in the DSH registry`);
    }
    try {
        await llm.resolveModelInfo(target.provider, target.model, signal);
    }
    catch (error) {
        throw new QuotaRouterError('ROUTE_MODEL_UNRESOLVED', `model "${target.model}" of provider "${target.provider}" could not be resolved`, { cause: error });
    }
    if (target.reasoningEffort !== undefined) {
        try {
            await llm.resolveCallConfig({ provider: target.provider, model: target.model, reasoningEffort: ReasoningEffortId(target.reasoningEffort) }, signal);
        }
        catch (error) {
            throw new QuotaRouterError('ROUTE_REASONING_INVALID', `reasoning effort "${target.reasoningEffort}" is unsupported by ${target.provider}/${target.model}`, { cause: error });
        }
    }
    return { ...target };
}
//# sourceMappingURL=catalog.js.map