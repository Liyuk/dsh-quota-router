import { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type { RouteTarget } from './types.ts'
import { QuotaRouterError } from './errors.ts'

/** Minimal structural DSH LLM surface; keeps native provider ownership in DSH. */
export interface NativeLlm {
  listProviders(): Array<{ id: string }>
  resolveModelInfo(provider: string, model: string, signal?: AbortSignal): Promise<unknown>
  resolveCallConfig(config: { provider: string; model: string; reasoningEffort?: unknown }, signal?: AbortSignal): Promise<{ provider: string; model: string; reasoningEffort?: string }>
}

export async function resolveTarget(llm: NativeLlm, target: RouteTarget, signal?: AbortSignal): Promise<RouteTarget> {
  if (!llm.listProviders().some((provider) => provider.id === target.provider)) {
    throw new QuotaRouterError('ROUTE_PROVIDER_INACTIVE', `provider "${target.provider}" is not active in the DSH registry`)
  }
  try {
    await llm.resolveModelInfo(target.provider, target.model, signal)
  } catch (error) {
    throw new QuotaRouterError('ROUTE_MODEL_UNRESOLVED', `model "${target.model}" of provider "${target.provider}" could not be resolved`, { cause: error })
  }
  if (target.reasoningEffort !== undefined) {
    try {
      await llm.resolveCallConfig({ provider: target.provider, model: target.model, reasoningEffort: ReasoningEffortId(target.reasoningEffort) }, signal)
    } catch (error) {
      throw new QuotaRouterError('ROUTE_REASONING_INVALID', `reasoning effort "${target.reasoningEffort}" is unsupported by ${target.provider}/${target.model}`, { cause: error })
    }
  }
  return { ...target }
}
