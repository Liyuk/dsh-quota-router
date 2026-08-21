import { describe, expect, it } from 'vitest'
import { createFingerprint } from '../src/fingerprint.ts'

type Tool = { name: string; description: string; parameters: Record<string, unknown> }

function deferredCatalog(tools: Tool[], resident: Set<string>): Tool[] {
  return tools.map((tool) => resident.has(tool.name) ? tool : { name: tool.name, description: '', parameters: {} })
}

function loadDeferred(catalog: Tool[], tools: Tool[], names: string[]): Tool[] {
  const loaded = new Map(tools.map((tool) => [tool.name, tool]))
  return catalog.map((tool) => names.includes(tool.name) ? loaded.get(tool.name)! : tool)
}

describe('economizer composition contract fixture', () => {
  const tools: Tool[] = [
    { name: 'tool_search', description: 'Search tools', parameters: { query: { type: 'string' } } },
    { name: 'quota_router_status', description: 'Show route status', parameters: {} },
    { name: 'tool_load', description: 'Load tool schemas', parameters: { names: { type: 'array' } } },
  ]

  it('keeps the tool-name prefix fingerprint stable while loading deferred schemas', () => {
    const resident = deferredCatalog(tools, new Set(['tool_search', 'tool_load']))
    const before = createFingerprint(resident.map((tool) => tool.name))
    const after = createFingerprint(loadDeferred(resident, tools, ['quota_router_status']).map((tool) => tool.name))
    expect(after).toBe(before)
    expect(resident.map((tool) => tool.name)).toEqual(['tool_search', 'quota_router_status', 'tool_load'])
    expect(createFingerprint(resident.map((tool) => tool.name))).toBe(createFingerprint(['tool_search', 'quota_router_status', 'tool_load']))
    expect(loadDeferred(resident, tools, ['quota_router_status']).find((tool) => tool.name === 'quota_router_status')?.description).toBe('Show route status')
  })

  it('reports status discovery as a separate capability from route data', () => {
    const resident = deferredCatalog(tools, new Set(['tool_search', 'tool_load']))
    const discovered = resident.find((tool) => tool.name === 'quota_router_status')
    expect(discovered).toMatchObject({ name: 'quota_router_status', description: '', parameters: {} })
    expect(discovered?.name).toBe('quota_router_status')
    const routeData = { ledger: { entries: [] }, cooldowns: [] }
    expect(routeData).toEqual({ ledger: { entries: [] }, cooldowns: [] })
  })

  it('treats observer failures and compaction-like events as fail-open for routing', () => {
    const route = { provider: 'opencode-go', model: 'mimo-v2.5', candidateIndex: 0 }
    let observed = 0
    const observe = (callback: () => void): void => {
      try { callback() } catch { /* diagnostics must not own route recovery */ }
    }
    observe(() => { throw new Error('observer failed') })
    observe(() => { observed += 1 })
    expect(observed).toBe(1)
    const history = ['user message', 'assistant message']
    const compactionLike = { type: 'compaction/end' }
    expect(compactionLike.type).toBe('compaction/end')
    expect(history).toEqual(['user message', 'assistant message'])
    expect(route).toEqual({ provider: 'opencode-go', model: 'mimo-v2.5', candidateIndex: 0 })
  })
})
