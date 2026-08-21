import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { loadLocalCatalog, type LocalCatalog } from './catalog'
import { createSessionReceiptStore } from './receipt-store'
import { RouteReceiptView } from './RouteReceiptView'
import { QuotaRouterSettings, type SettingsCatalog } from './Settings'

export const name = '@liyuk/dsh-quota-router/client'
export const inject = ['slots', 'connection', 'remote']

export function apply(ctx: ClientContext): void {
  const connection = ctx.get('connection') as ConnectionHandle
  let generation = 0
  let state: { catalog?: LocalCatalog; error?: string } = {}
  const listeners = new Set<() => void>()
  const notify = (): void => { for (const listener of listeners) listener() }
  const refresh = async (): Promise<void> => {
    const current = ++generation
    try {
      const next = await loadLocalCatalog(connection)
      if (current !== generation) return
      state = { catalog: next }
    } catch (error) {
      if (current !== generation) return
      state = { ...state, error: error instanceof Error ? error.message : String(error) }
    }
    notify()
  }
  const view = (): SettingsCatalog => ({ getSnapshot: () => state, refresh, subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) } })

  ctx.effect(() => {
    void refresh()
    const remote = ctx.remote as unknown as { $on(event: 'llm/adapters-updated' | 'settings/document-updated', listener: () => void): () => void }
    const disposeAdapters = remote.$on('llm/adapters-updated', () => { void refresh() })
    const disposeSettings = remote.$on('settings/document-updated', () => { void refresh() })
    const disposeReset = ctx.on('connection/reset', () => { void refresh() })
    return () => { disposeAdapters(); disposeSettings(); disposeReset(); generation += 1 }
  }, 'dsh-quota-router: local model catalog')

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'quota-router',
    order: 45,
    label: 'Quota Router',
    inject: () => ({ catalog: view() }),
  }, QuotaRouterSettings))

  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'quota-router-receipt',
    order: 20,
    label: 'Route Receipt',
    inject: (sessionId: string) => ({ store: createSessionReceiptStore(sessionId) }),
  }, RouteReceiptView))
}
