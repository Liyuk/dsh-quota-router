import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type CSSProperties, type ButtonHTMLAttributes, type JSX } from 'react'
import { groupFor, modelFor, type LocalCatalog } from './catalog'
import { installQuotaRouterStyles } from './SettingsStyles'

const SETTINGS_ROUTE = '/_dsh/quota-router/settings'

export type SourceTier = 'free' | 'subscription' | 'unlimited' | 'quota' | 'payg' | 'paid' | 'manual' | 'emergency'
export const SOURCE_TIERS: SourceTier[] = ['free', 'subscription', 'unlimited', 'quota', 'payg', 'paid', 'manual', 'emergency']

type ModelRouteConfig = { model: string; reasoningEffort?: string }
export type SourceConfig = { id: string; provider: string; name?: string; tier: SourceTier; priority: number; enabled?: boolean; autoEligible?: boolean }
export type ProfileConfig = { id: string; enabled?: boolean; keywords: string[]; reasoningEffort?: string; modelBySource: Record<string, string | ModelRouteConfig> }
export type QuotaRouterConfig = { enabled?: boolean; matchCase?: boolean; transientFailureThreshold?: number; cooldownMs?: number; ledgerLimit?: number; allowPaidFallback?: boolean; sources?: SourceConfig[]; profiles?: ProfileConfig[] }

type Snapshot = { namespace: string; value: QuotaRouterConfig; base?: Partial<QuotaRouterConfig>; user?: Partial<QuotaRouterConfig>; revision: number; writable: boolean }
export interface SettingsCatalog {
  getSnapshot(): { catalog?: LocalCatalog; error?: string }
  refresh(): Promise<void>
  subscribe(listener: () => void): () => void
}
type SettingsProps = { catalog: SettingsCatalog }
type Draft = Required<Pick<QuotaRouterConfig, 'enabled' | 'matchCase' | 'transientFailureThreshold' | 'cooldownMs' | 'ledgerLimit' | 'allowPaidFallback' | 'sources' | 'profiles'>> & Record<string, unknown>

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const equal = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right)

export function normalizeConfig(config: QuotaRouterConfig): Draft {
  return {
    ...clone(config) as Record<string, unknown>,
    enabled: config.enabled !== false,
    matchCase: config.matchCase === true,
    transientFailureThreshold: config.transientFailureThreshold ?? 2,
    cooldownMs: config.cooldownMs ?? 60_000,
    ledgerLimit: config.ledgerLimit ?? 200,
    allowPaidFallback: config.allowPaidFallback === true,
    sources: clone(config.sources ?? []),
    profiles: clone(config.profiles ?? []),
  }
}

function trimConfig(draft: Draft): Draft {
  const sources = draft.sources.map((source) => ({ ...source, id: source.id.trim(), provider: source.provider.trim(), ...(source.name?.trim() ? { name: source.name.trim() } : {}) }))
  const profiles = draft.profiles.map((profile) => ({
    ...profile,
    id: profile.id.trim(),
    keywords: profile.keywords.map((keyword) => keyword.trim()).filter(Boolean),
    ...(profile.reasoningEffort?.trim() ? { reasoningEffort: profile.reasoningEffort.trim() } : {}),
  }))
  return { ...draft, sources, profiles }
}

export function eligibility(source: SourceConfig, allowPaidFallback: boolean): { automatic: boolean; reason: string; tone: 'safe' | 'warning' | 'muted' } {
  if (source.enabled === false) return { automatic: false, reason: '来源已禁用', tone: 'muted' }
  if (source.tier === 'manual' || source.tier === 'emergency') return { automatic: false, reason: `${source.tier} 始终手动`, tone: 'muted' }
  if (source.tier === 'paid' && !allowPaidFallback) return { automatic: false, reason: '付费保护未开启', tone: 'warning' }
  if (source.autoEligible === false) return { automatic: false, reason: '用户关闭自动选择', tone: 'muted' }
  return { automatic: true, reason: source.tier === 'paid' ? '已确认允许付费 fallback' : '自动候选', tone: source.tier === 'paid' ? 'warning' : 'safe' }
}

function routeFields(route: string | ModelRouteConfig | undefined): { model: string; reasoningEffort: string } {
  return typeof route === 'string' ? { model: route, reasoningEffort: '' } : { model: route?.model ?? '', reasoningEffort: route?.reasoningEffort ?? '' }
}
function routeValue(model: string, reasoningEffort: string): string | ModelRouteConfig { return reasoningEffort.trim() === '' ? model.trim() : { model: model.trim(), reasoningEffort: reasoningEffort.trim() } }
function prioritySources(sources: SourceConfig[]): SourceConfig[] { return sources.map((source, index) => ({ source, index })).sort((left, right) => left.source.priority - right.source.priority || left.index - right.index).map(({ source }) => source) }
function swap<T>(items: T[], from: number, to: number): T[] { if (to < 0 || to >= items.length) return items; const next = [...items]; const [item] = next.splice(from, 1); if (item !== undefined) next.splice(to, 0, item); return next }

export function configErrors(draft: Draft): string[] {
  const config = trimConfig(draft)
  const errors: string[] = []
  const sourceIds = new Set<string>()
  const priorities = new Set<number>()
  for (const [index, source] of config.sources.entries()) {
    if (source.id === '') errors.push(`来源 ${index + 1} 缺少 ID`)
    if (sourceIds.has(source.id)) errors.push(`来源 ID 重复：${source.id}`)
    sourceIds.add(source.id)
    if (source.provider === '') errors.push(`来源 ${source.id || index + 1} 缺少 DSH provider ID`)
    if (!Number.isSafeInteger(source.priority) || source.priority < 1) errors.push(`来源 ${source.id || index + 1} 的优先级必须是正整数`)
    if (priorities.has(source.priority)) errors.push(`优先级 ${source.priority} 重复；请明确排序`)
    priorities.add(source.priority)
  }
  const profileIds = new Set<string>()
  for (const [index, profile] of config.profiles.entries()) {
    if (profile.id === '') errors.push(`任务 ${index + 1} 缺少 ID`)
    if (profileIds.has(profile.id)) errors.push(`任务 ID 重复：${profile.id}`)
    profileIds.add(profile.id)
    if (profile.keywords.length === 0) errors.push(`任务 ${profile.id || index + 1} 至少需要一个关键词`)
    if (Object.keys(profile.modelBySource).length === 0) errors.push(`任务 ${profile.id || index + 1} 至少需要一个来源模型映射`)
    for (const [sourceId, route] of Object.entries(profile.modelBySource)) {
      if (!sourceIds.has(sourceId)) errors.push(`任务 ${profile.id || index + 1} 引用了不存在的来源：${sourceId}`)
      if (routeFields(route).model.trim() === '') errors.push(`任务 ${profile.id || index + 1} 的 ${sourceId} 缺少模型 ID`)
    }
  }
  if (!Number.isSafeInteger(config.transientFailureThreshold) || config.transientFailureThreshold < 1) errors.push('瞬态失败阈值必须是正整数')
  if (!Number.isFinite(config.cooldownMs) || config.cooldownMs < 1) errors.push('冷却时间必须大于 0')
  if (!Number.isSafeInteger(config.ledgerLimit) || config.ledgerLimit < 1) errors.push('Ledger 条数必须是正整数')
  return errors
}

export function projectedChains(draft: Draft): Array<{ profile: ProfileConfig; candidates: Array<{ source: SourceConfig; model: string; reasoningEffort: string; status: ReturnType<typeof eligibility> }> }> {
  return draft.profiles.map((profile) => ({
    profile,
    candidates: prioritySources(draft.sources).flatMap((source) => {
      const route = profile.modelBySource[source.id]
      if (route === undefined) return []
      const fields = routeFields(route)
      return [{ source, model: fields.model, reasoningEffort: fields.reasoningEffort || profile.reasoningEffort || '', status: eligibility(source, draft.allowPaidFallback) }]
    }),
  }))
}

function changedUserConfig(snapshot: Snapshot, draft: Draft): QuotaRouterConfig {
  const original = normalizeConfig(snapshot.value)
  const user = clone(snapshot.user ?? {}) as QuotaRouterConfig
  const userRecord = user as Record<string, unknown>
  for (const key of ['enabled', 'matchCase', 'transientFailureThreshold', 'cooldownMs', 'ledgerLimit', 'allowPaidFallback', 'sources', 'profiles'] as const) {
    if (!equal(draft[key], original[key])) userRecord[key] = draft[key]
  }
  delete userRecord.compaction
  return user
}

async function api<T>(method: 'GET' | 'POST', body?: unknown): Promise<T> {
  const response = await fetch(SETTINGS_ROUTE, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const payload = await response.json() as { ok: boolean; value?: T; error?: { message: string } }
  if (!response.ok || !payload.ok || payload.value === undefined) throw new Error(payload.error?.message ?? '请求失败')
  return payload.value
}

function numeric(set: (value: number) => void): (event: ChangeEvent<HTMLInputElement>) => void { return (event) => set(Number(event.target.value)) }

function CatalogProviderSelect({ value, catalog, disabled, onChange }: { value: string; catalog?: LocalCatalog | undefined; disabled: boolean; onChange(value: string): void }): JSX.Element {
  const providers = catalog?.providers ?? []
  return <select value={value} disabled={disabled || providers.length === 0} aria-label="DSH provider" onChange={(event) => onChange(event.target.value)}>
    {value === '' && <option value="">选择本地 DSH provider</option>}
    {value !== '' && !providers.some((provider) => provider.provider === value) && <option value={value}>{value}（未在本地目录中列出）</option>}
    {providers.map((provider) => <option key={provider.provider} value={provider.provider}>{provider.displayName} · {provider.provider}{provider.active ? '' : '（未激活）'}</option>)}
  </select>
}

function CatalogModelPicker({ provider, model, effort, catalog, disabled, onChange }: { provider: string; model: string; effort: string; catalog?: LocalCatalog | undefined; disabled: boolean; onChange(model: string, effort: string): void }): JSX.Element {
  const group = groupFor(catalog, provider)
  const selected = modelFor(catalog, provider, model)
  const listId = `quota-models-${useId().replaceAll(':', '')}`
  return <div className="quota-catalog-fields" style={styles.catalogFields}>
    <input list={listId} aria-label={`${provider} model`} placeholder={group === undefined ? '本地目录不可用；可输入模型 ID' : '选择或输入模型 ID'} value={model} disabled={disabled} onChange={(event) => onChange(event.target.value, '')} />
    <datalist id={listId}>{group?.models.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}</datalist>
    <select aria-label={`${provider} reasoning effort`} value={effort} disabled={disabled || model === '' || selected?.reasoning === undefined} onChange={(event) => onChange(model, event.target.value)}>
      <option value="">默认 effort</option>
      {selected?.reasoning?.efforts.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
      {effort !== '' && !selected?.reasoning?.efforts.some((candidate) => candidate.id === effort) && <option value={effort}>{effort}（未列出）</option>}
    </select>
  </div>
}

function Badge({ tone, children }: { tone: 'safe' | 'warning' | 'muted' | 'danger'; children: string }): JSX.Element { return <span className="quota-badge" style={{ ...styles.badge, ...(tone === 'safe' ? styles.safe : tone === 'warning' ? styles.warning : tone === 'danger' ? styles.danger : styles.mutedBadge) }}>{children}</span> }
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'danger' }
function Button({ children, className, variant = 'default', ...props }: ButtonProps): JSX.Element {
  const variantStyle = variant === 'primary' ? styles.primaryButton : variant === 'danger' ? styles.dangerButton : undefined
  return <button type="button" {...props} className={`quota-button quota-button--${variant}${className === undefined ? '' : ` ${className}`}`} style={{ ...styles.button, ...variantStyle, ...(props.disabled ? styles.disabled : {}) }}>{children}</button>
}

export function QuotaRouterSettings({ catalog: catalogSource }: SettingsProps): JSX.Element {
  const catalogState = useSyncExternalStore(catalogSource.subscribe, catalogSource.getSnapshot, catalogSource.getSnapshot)
  const catalog = catalogState.catalog
  const catalogError = catalogState.error
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [draft, setDraft] = useState<Draft>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [editing, setEditing] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<SourceConfig>()
  const editorPanelRef = useRef<HTMLDivElement>(null)

  const load = async (discard = false): Promise<void> => {
    if (!discard && draft !== undefined && snapshot !== undefined && !equal(draft, normalizeConfig(snapshot.value))) { setMessage('有未保存修改；再次点击“放弃并重新加载”确认。'); return }
    setBusy(true)
    try { const next = await api<Snapshot>('GET'); setSnapshot(next); setDraft(normalizeConfig(next.value)); setMessage('') } catch (error) { setMessage(error instanceof Error ? error.message : '无法加载设置') } finally { setBusy(false) }
  }
  useEffect(() => { void load(true) }, [])
  useEffect(() => installQuotaRouterStyles(), [])

  const errors = useMemo(() => draft === undefined ? [] : configErrors(draft), [draft])
  const chains = useMemo(() => draft === undefined ? [] : projectedChains(draft), [draft])
  const dirty = draft !== undefined && snapshot !== undefined && !equal(draft, normalizeConfig(snapshot.value))
  const automaticCount = draft === undefined ? 0 : projectedChains(draft).flatMap((chain) => chain.candidates).filter((candidate) => candidate.status.automatic).length
  const paidWarnings = draft === undefined ? [] : draft.sources.filter((source) => source.tier === 'paid' && source.autoEligible !== false)
  useEffect(() => {
    if (!editing) return
    const frame = requestAnimationFrame(() => editorPanelRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [editing])
  useEffect(() => {
    if (!editing) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (dirty) setConfirmDiscard(true)
      else setEditing(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [dirty, editing])

  const update = (patch: Partial<Draft>): void => setDraft((current) => current === undefined ? current : { ...current, ...patch })
  const updateSource = (index: number, patch: Partial<SourceConfig>): void => update({ sources: (draft?.sources ?? []).map((source, current) => current === index ? { ...source, ...patch } : source) })
  const updateProfile = (index: number, patch: Partial<ProfileConfig>): void => update({ profiles: (draft?.profiles ?? []).map((profile, current) => current === index ? { ...profile, ...patch } : profile) })

  const save = async (): Promise<void> => {
    if (snapshot === undefined || draft === undefined || errors.length > 0) return
    setBusy(true)
    try {
      const next = await api<Snapshot>('POST', { action: 'save', expectedRevision: snapshot.revision, value: changedUserConfig(snapshot, trimConfig(draft)) })
      setSnapshot(next); setDraft(normalizeConfig(next.value)); setMessage('已保存：路由器将实时重新校验候选。')
    } catch (error) { setMessage(error instanceof Error ? error.message : '保存失败') } finally { setBusy(false) }
  }

  if (snapshot === undefined || draft === undefined) return <main data-quota-router-settings="true" className="quota-page" style={styles.page}><section style={styles.card}><h1>Quota Router</h1><p>{message || '正在加载设置…'}</p><Button onClick={() => void load(true)}>重试</Button></section></main>

  const readOnly = !snapshot.writable || busy
  const removeSource = (source: SourceConfig): void => {
    const mapped = draft.profiles.filter((profile) => profile.modelBySource[source.id] !== undefined).length
    if (mapped > 0) { setConfirmDelete(source); return }
    update({ sources: draft.sources.filter((item) => item !== source) })
  }

  return <main data-quota-router-settings="true" className="quota-page" style={styles.page}>
    <header className="quota-hero" style={styles.hero}>
      <div><p style={styles.eyebrow}>DSH POLICY LAYER</p><h1 style={styles.title}>Quota Router</h1><p style={styles.subtitle}>把“先用哪个来源”与“这个任务到该来源用哪个模型”分开配置，得到可解释、可控的 fallback 链。</p></div>
      <div className="quota-hero-stats" style={styles.heroStats}><div className="quota-stat"><strong>{draft.enabled ? '已启用' : '已停用'}</strong><span>路由策略</span></div><div className="quota-stat"><strong>{draft.sources.length}</strong><span>来源</span></div><div className="quota-stat"><strong>{draft.profiles.filter((profile) => profile.enabled !== false).length}</strong><span>启用任务</span></div><div className="quota-stat"><strong>{automaticCount}</strong><span>自动候选</span></div><Button onClick={() => setEditing(true)} disabled={busy}>编辑策略</Button></div>
    </header>

    <section style={styles.ownership} aria-label="Quota Router responsibilities">
      <div><Badge tone="safe">你可以配置</Badge><h2 style={styles.ownershipTitle}>路由策略</h2><p>选择哪些来源优先、哪些关键词属于哪个任务、每个来源使用哪个模型，以及付费保护、重试阈值、冷却时间和记录保留量。</p></div>
      <div><Badge tone="muted">插件负责</Badge><h2 style={styles.ownershipTitle}>选择与切换</h2><p>先匹配第一个符合条件的任务；只使用 DSH 已注册并验证通过的模型。配额或权限失败会切到下一候选，暂态错误会先交给 DSH 重试，达到阈值后才冷却并切换。</p></div>
      <div><Badge tone="warning">DSH 负责</Badge><h2 style={styles.ownershipTitle}>基础设施</h2><p>provider、凭据、模型目录、模型能力、实际请求和 adapter 重试由 DSH 管理。请到 <strong>DSH Models</strong> 和 <strong>compaction-basic</strong> 设置。</p></div>
      <div><Badge tone="warning">请注意</Badge><h2 style={styles.ownershipTitle}>它不保证什么</h2><p>它不训练或改善模型，也不保证 fallback 一定成功。所有候选都不可用时保留 DSH 原始错误；Route Receipt 和 ledger 目前只保留有限的进程内记录，不是永久账单。</p></div>
    </section>

    <section style={styles.card}><header style={styles.cardHeader}><div><p style={styles.eyebrow}>CURRENT CONFIGURATION</p><h2>当前路由结果</h2><p style={styles.small}>这里只展示配置投影；点击“编辑策略”后在宽弹层中修改。</p></div><Button onClick={() => void load(true)} disabled={busy}>刷新</Button></header><div style={styles.summaryList}>{chains.map(({ profile, candidates }, profileIndex) => <article style={styles.summaryRow} key={`${profile.id}-${profileIndex}`}><div><strong>{profile.id || '未命名任务'}</strong><small>{profile.keywords.slice(0, 4).join(' · ') || '无关键词'}{profile.keywords.length > 4 ? ' …' : ''}</small></div><div style={styles.summaryChain}>{candidates.length === 0 ? <span style={styles.small}>没有来源映射</span> : candidates.map((candidate, candidateIndex) => <span key={`${candidate.source.id}-${candidateIndex}`} style={styles.summaryRoute}><code>{candidate.source.provider}/{candidate.model}</code><Badge tone={candidate.status.tone}>{candidate.status.automatic ? '自动' : '跳过'}</Badge></span>)}</div></article>)}</div></section>

    {editing && <div className="quota-editor-modal" role="dialog" aria-modal="true" aria-labelledby="quota-editor-title"><div ref={editorPanelRef} className="quota-editor-panel" tabIndex={-1}><header className="quota-editor-header"><div><p style={styles.eyebrow}>POLICY EDITOR</p><h2 id="quota-editor-title">编辑 Quota Router 策略</h2><p style={styles.small}>{dirty ? '有未保存修改' : '当前配置已保存'} · 本地模型目录用于辅助选择，DSH native validation 是最终校验。</p></div><div style={styles.actions}><Button onClick={() => { if (dirty) setConfirmDiscard(true); else setEditing(false) }}>取消</Button><Button variant="primary" disabled={busy || !snapshot.writable || errors.length > 0 || !dirty} onClick={() => void save().then(() => setEditing(false))}>保存</Button></div></header>

    <div className="quota-editor-body">
    {message !== '' && <p style={styles.notice}>{message}</p>}
    {catalogError !== undefined && <p style={styles.paidAlert}><Badge tone="warning">本地目录暂不可用</Badge> {catalogError}。已保存的 provider/model 保持不变；可继续使用自定义 model ID，运行时仍由 DSH native validation 最终校验。</p>}
    {!snapshot.writable && <p style={styles.error}>当前 Settings provider 是只读状态；页面仅供查看。</p>}
    {paidWarnings.length > 0 && <section style={styles.paidAlert}><Badge tone="warning">付费风险</Badge><strong>{paidWarnings.map((source) => source.id).join('、')} 标记为 paid。</strong><p>只有开启“允许自动付费 fallback”后，它们才会自动路由；默认关闭以避免意外消耗。</p></section>}
    {errors.length > 0 && <section style={styles.error}><strong>保存前请修复：</strong><ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul></section>}

    <section className="quota-editor-card" style={styles.editorCard}><header className="quota-card-header" style={styles.cardHeader}><div><p style={styles.eyebrow}>USER POLICY</p><h2>全局行为</h2></div><p style={styles.small}>这些是用户策略；稳定/瞬态错误分类和 fallback 算法本身由插件固定实现。</p></header><div className="quota-fields quota-global-fields" style={styles.fields}>
      <label className="quota-toggle" style={styles.toggle}><input type="checkbox" checked={draft.enabled} disabled={readOnly} onChange={(event) => update({ enabled: event.target.checked })} /><span>启用 Quota Router</span></label>
      <label className="quota-toggle" style={styles.toggle}><input type="checkbox" checked={draft.matchCase} disabled={readOnly} onChange={(event) => update({ matchCase: event.target.checked })} /><span>关键词区分大小写</span></label>
      <label className="quota-toggle" style={styles.toggle}><input type="checkbox" checked={draft.allowPaidFallback} disabled={readOnly} onChange={(event) => update({ allowPaidFallback: event.target.checked })} /><span>允许自动付费 fallback</span></label>
      <Field label="瞬态失败阈值" hint="同一 source route 累积到此次数才冷却"><input type="number" min="1" value={draft.transientFailureThreshold} disabled={readOnly} onChange={numeric((value) => update({ transientFailureThreshold: value }))} /></Field>
      <Field label="冷却时间" hint="毫秒"><input type="number" min="1" value={draft.cooldownMs} disabled={readOnly} onChange={numeric((value) => update({ cooldownMs: value }))} /></Field>
      <Field label="Ledger 保留" hint="最近路由决策条数"><input type="number" min="1" value={draft.ledgerLimit} disabled={readOnly} onChange={numeric((value) => update({ ledgerLimit: value }))} /></Field>
    </div></section>

    <section className="quota-editor-card" style={styles.editorCard}><header className="quota-card-header" style={styles.cardHeader}><div><p style={styles.eyebrow}>GLOBAL SOURCE ORDER</p><h2>来源优先级</h2><p style={styles.small}>数字越小越优先。tier 只是你的成本/用途标签，绝不改变排序，也不保证真实价格或余额。</p></div><Button disabled={readOnly} onClick={() => { const priority = Math.max(0, ...draft.sources.map((source) => source.priority)) + 1; update({ sources: [...draft.sources, { id: '', provider: '', tier: 'subscription', priority, autoEligible: true }] }) }}>添加来源</Button></header>
      <div className="quota-source-list" style={styles.list}>{prioritySources(draft.sources).map((source) => { const rawIndex = draft.sources.indexOf(source); const status = eligibility(source, draft.allowPaidFallback); const mapped = draft.profiles.filter((profile) => profile.modelBySource[source.id] !== undefined).length; return <article style={styles.sourceCard} key={`${source.id}-${rawIndex}`}><header style={styles.itemHeader}><div><Badge tone={status.tone}>{status.reason}</Badge><strong style={styles.rank}>#{source.priority}</strong><span>{source.id || '新来源'}</span></div><div style={styles.actions}><Button disabled={readOnly || rawIndex === 0} onClick={() => update({ sources: swap(draft.sources, rawIndex, rawIndex - 1).map((item, index) => ({ ...item, priority: index + 1 })) })}>↑</Button><Button disabled={readOnly || rawIndex === draft.sources.length - 1} onClick={() => update({ sources: swap(draft.sources, rawIndex, rawIndex + 1).map((item, index) => ({ ...item, priority: index + 1 })) })}>↓</Button><Button disabled={readOnly} onClick={() => removeSource(source)}>删除</Button></div></header><div className="quota-fields quota-source-fields" style={styles.fields}><Field label="来源 ID" hint="保存后为稳定映射 key"><input value={source.id} disabled={readOnly || source.id.trim() !== ''} onChange={(event) => updateSource(rawIndex, { id: event.target.value })} /></Field><Field label="DSH Provider" hint="读取本地 DSH Models 目录"><CatalogProviderSelect value={source.provider} catalog={catalog} disabled={readOnly} onChange={(provider) => updateSource(rawIndex, { provider })} /></Field><Field label="显示名称"><input value={source.name ?? ''} disabled={readOnly} onChange={(event) => updateSource(rawIndex, { name: event.target.value })} /></Field><Field label="Tier"><select value={source.tier} disabled={readOnly} onChange={(event) => updateSource(rawIndex, { tier: event.target.value as SourceTier })}>{SOURCE_TIERS.map((tier) => <option key={tier}>{tier}</option>)}</select></Field><Field label="Priority"><input type="number" min="1" value={source.priority} disabled={readOnly} onChange={numeric((value) => updateSource(rawIndex, { priority: value }))} /></Field><label className="quota-toggle" style={styles.toggle}><input type="checkbox" checked={source.enabled !== false} disabled={readOnly} onChange={(event) => updateSource(rawIndex, { enabled: event.target.checked })} /><span>启用来源</span></label><label className="quota-toggle" style={styles.toggle}><input type="checkbox" checked={source.autoEligible !== false} disabled={readOnly || source.tier === 'manual' || source.tier === 'emergency'} onChange={(event) => updateSource(rawIndex, { autoEligible: event.target.checked })} /><span>允许自动候选</span></label></div><p style={styles.small}>映射到 {mapped} 个 profile · 运行时会进行 DSH native provider/model validation。</p></article>})}</div>
    </section>

    <section className="quota-editor-card" style={styles.editorCard}><header className="quota-card-header" style={styles.cardHeader}><div><p style={styles.eyebrow}>TASK MODEL DECOMPOSITION</p><h2>任务 Profile</h2><p style={styles.small}>profile 顺序就是 first-match 顺序。把更具体的关键词放在更通用的 profile 前面。</p></div><Button disabled={readOnly} onClick={() => update({ profiles: [...draft.profiles, { id: '', keywords: [], modelBySource: {} }] })}>添加任务</Button></header>
      {draft.profiles.map((profile, index) => <article style={styles.profileCard} key={`${profile.id}-${index}`}><header style={styles.itemHeader}><div><strong>#{index + 1} {profile.id || '新任务'}</strong>{profile.enabled === false && <Badge tone="muted">已禁用，不参与匹配</Badge>}</div><div style={styles.actions}><Button disabled={readOnly || index === 0} onClick={() => update({ profiles: swap(draft.profiles, index, index - 1) })}>↑</Button><Button disabled={readOnly || index === draft.profiles.length - 1} onClick={() => update({ profiles: swap(draft.profiles, index, index + 1) })}>↓</Button><Button disabled={readOnly} onClick={() => update({ profiles: draft.profiles.filter((_, current) => current !== index) })}>删除</Button></div></header><div className="quota-fields quota-profile-fields" style={styles.fields}><Field label="Profile ID"><input value={profile.id} disabled={readOnly} onChange={(event) => updateProfile(index, { id: event.target.value })} /></Field><Field label="关键词" hint="逗号分隔，任意命中"><input value={profile.keywords.join(', ')} disabled={readOnly} onChange={(event) => updateProfile(index, { keywords: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) })} /></Field><Field label="默认 Reasoning Effort"><input value={profile.reasoningEffort ?? ''} placeholder="可选；由 DSH 校验" disabled={readOnly} onChange={(event) => { const profiles = draft.profiles.map((current, currentIndex) => { if (currentIndex !== index) return current; const next = { ...current }; if (event.target.value.trim() === '') delete next.reasoningEffort; else next.reasoningEffort = event.target.value; return next }); update({ profiles }) }} /></Field><label className="quota-toggle" style={styles.toggle}><input type="checkbox" checked={profile.enabled !== false} disabled={readOnly} onChange={(event) => updateProfile(index, { enabled: event.target.checked })} /><span>启用此 profile</span></label></div><div style={styles.mapping}><h3>此任务在每个来源使用的模型</h3>{prioritySources(draft.sources).map((source, sourceIndex) => { const fields = routeFields(profile.modelBySource[source.id]); const status = eligibility(source, draft.allowPaidFallback); return <div className="quota-mapping-row" style={styles.mappingRow} key={`${source.id}-${source.priority}-${sourceIndex}`}><div><strong>#{source.priority} {source.id}</strong><small>{source.provider} · {source.tier}</small></div><Field label={`${source.id} model / effort`}><CatalogModelPicker provider={source.provider} model={fields.model} effort={fields.reasoningEffort} catalog={catalog} disabled={readOnly} onChange={(model, effort) => { const mapping = { ...profile.modelBySource }; if (model.trim() === '') delete mapping[source.id]; else mapping[source.id] = routeValue(model, effort); updateProfile(index, { modelBySource: mapping }) }} /></Field><Badge tone={status.tone}>{status.automatic ? '自动' : '自动跳过'}</Badge></div>})}</div></article>)}
    </section>

    <section className="quota-editor-card" style={styles.editorCard}><header className="quota-card-header" style={styles.cardHeader}><div><p style={styles.eyebrow}>EFFECTIVE FALLBACK CHAINS</p><h2>展开后的候选链</h2><p style={styles.small}>这是配置投影：它展示 priority + profile mapping 的结果，但不代表 DSH catalog 当前验证健康；请使用 <code>quota_router_status</code> 看运行时 cooldown、ledger 与 usage。</p></div></header>{chains.map(({ profile, candidates }, profileIndex) => <article style={styles.chainCard} key={`${profile.id}-${profileIndex}`}><header><strong>#{draft.profiles.indexOf(profile) + 1} {profile.id || '未命名任务'}</strong>{profile.enabled === false && <Badge tone="muted">不参与 first-match</Badge>}</header>{candidates.length === 0 ? <p style={styles.small}>没有映射来源。</p> : <ol>{candidates.map((candidate, candidateIndex) => <li key={`${candidate.source.id}-${candidateIndex}`}><code>{candidate.source.provider}/{candidate.model}{candidate.reasoningEffort === '' ? '' : ` (${candidate.reasoningEffort})`}</code><span>priority {candidate.source.priority} · {candidate.source.tier}</span><Badge tone={candidate.status.tone}>{candidate.status.reason}</Badge></li>)}</ol>}</article>)}</section>

    </div>

    <footer className="quota-save-bar" style={styles.saveBar}><div>{dirty ? <Badge tone="warning">有未保存修改</Badge> : <Badge tone="safe">已与已保存配置一致</Badge>}<span style={styles.small}>配置写入 DSH Settings；provider、凭据、模型目录不会在此页面修改。</span></div><div style={styles.actions}><Button disabled={busy || !dirty} onClick={() => void load(true)}>放弃并重新加载</Button><Button variant="primary" disabled={busy || !snapshot.writable || errors.length > 0 || !dirty} onClick={() => void save()}>保存策略</Button></div></footer>

    {confirmDelete !== undefined && <div style={styles.overlay} role="dialog" aria-modal="true"><section style={styles.dialog}><h2>删除来源 {confirmDelete.id}？</h2><p>这会同时移除所有 profile 对该来源的模型映射。请确认后继续。</p><div style={styles.actions}><Button onClick={() => setConfirmDelete(undefined)}>取消</Button><Button variant="danger" onClick={() => { const source = confirmDelete; const sources = draft.sources.filter((item) => item !== source); const profiles = draft.profiles.map((profile) => { const modelBySource = { ...profile.modelBySource }; delete modelBySource[source.id]; return { ...profile, modelBySource } }); update({ sources, profiles }); setConfirmDelete(undefined) }}>确认删除映射和来源</Button></div></section></div>}
    </div></div>}
    {confirmDiscard && <div style={styles.overlay} role="dialog" aria-modal="true"><section style={styles.dialog}><h2>放弃未保存修改？</h2><p>当前编辑内容会丢失，并恢复到最后保存的策略。</p><div style={styles.actions}><Button onClick={() => setConfirmDiscard(false)}>继续编辑</Button><Button onClick={() => { setDraft(normalizeConfig(snapshot.value)); setConfirmDiscard(false); setEditing(false) }}>放弃修改</Button></div></section></div>}
  </main>
}

function Field({ label, hint, children }: { label: string; hint?: string; children: JSX.Element }): JSX.Element { return <label style={styles.field}><span>{label}</span>{children}{hint !== undefined && <small>{hint}</small>}</label> }

const styles: Record<string, CSSProperties> = {
  page: { maxWidth: 1240, margin: '0 auto', padding: 'clamp(16px, 3vw, 36px)', color: 'var(--dsh-fg, #1e293b)', fontFamily: 'ui-sans-serif, system-ui, sans-serif', background: 'var(--dsh-bg, transparent)' },
  hero: { display: 'flex', gap: 28, justifyContent: 'space-between', alignItems: 'end', padding: '28px', borderRadius: 14, background: 'color-mix(in srgb, var(--dsh-panel, #fff) 92%, #dbeafe)', border: '1px solid color-mix(in srgb, var(--dsh-border, #d7dee8) 76%, #93c5fd)', marginBottom: 18, flexWrap: 'wrap' },
  eyebrow: { letterSpacing: '.12em', fontWeight: 700, fontSize: 11, margin: 0, opacity: .65 }, title: { fontSize: 'clamp(30px, 5vw, 46px)', margin: '5px 0' }, subtitle: { maxWidth: 700, opacity: .8, margin: 0, lineHeight: 1.6 }, heroStats: { display: 'flex', gap: 18, flexWrap: 'wrap' },
  card: { border: '1px solid var(--dsh-border, rgba(100,116,139,.28))', borderRadius: 14, padding: 'clamp(16px, 2.5vw, 26px)', background: 'var(--dsh-panel, rgba(255,255,255,.03))', margin: '18px 0', boxShadow: '0 5px 16px rgba(15,23,42,.04)' }, editorCard: { border: '1px solid var(--dsh-border, rgba(100,116,139,.22))', borderRadius: 12, padding: 'clamp(16px, 2.2vw, 22px)', background: 'var(--dsh-panel, #fff)', margin: 0, boxShadow: 'none' },
  cardHeader: { display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start', flexWrap: 'wrap', marginBottom: 18 }, ownership: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12, margin: '18px 0' },
  fields: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 14, alignItems: 'end' }, field: { display: 'grid', gap: 5, fontSize: 13, fontWeight: 650 }, ownershipTitle: { fontSize: 16, margin: '9px 0 4px' },
  toggle: { display: 'flex', gap: 8, alignItems: 'center', minHeight: 36, fontSize: 14, fontWeight: 650 }, button: { border: '1px solid var(--dsh-border, #94a3b8)', background: 'var(--dsh-button, transparent)', color: 'inherit', borderRadius: 9, padding: '8px 13px', cursor: 'pointer', fontWeight: 700 }, primaryButton: { borderColor: '#2563eb', background: '#2563eb', color: '#fff' }, dangerButton: { borderColor: '#fecaca', background: '#fff7f7', color: '#b91c1c' }, disabled: { opacity: .45, cursor: 'not-allowed' }, actions: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  sourceCard: { borderTop: '1px solid var(--dsh-border, rgba(100,116,139,.28))', padding: '16px 0' }, profileCard: { borderTop: '1px solid var(--dsh-border, rgba(100,116,139,.28))', padding: '18px 0' }, itemHeader: { display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }, rank: { margin: '0 9px', color: '#6366f1' },
  summaryList: { display: 'grid', gap: 0 }, summaryRow: { display: 'grid', gridTemplateColumns: 'minmax(150px,.7fr) minmax(0,2fr)', gap: 16, padding: '14px 0', borderTop: '1px solid var(--dsh-border, rgba(100,116,139,.28))', minWidth: 0 }, summaryChain: { minWidth: 0 }, summaryRoute: { display: 'inline-flex', gap: 7, alignItems: 'center', margin: '0 8px 6px 0', maxWidth: '100%' }, mapping: { marginTop: 18 }, mappingRow: { display: 'grid', gridTemplateColumns: 'minmax(150px,.8fr) minmax(0,1.2fr) auto', gap: 12, alignItems: 'center', borderTop: '1px dashed var(--dsh-border, rgba(100,116,139,.28))', padding: '12px 0' }, catalogFields: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(130px,.5fr)', gap: 8, minWidth: 0 }, chainCard: { borderTop: '1px solid var(--dsh-border, rgba(100,116,139,.28))', padding: '14px 0' },
  badge: { display: 'inline-flex', width: 'fit-content', alignItems: 'center', borderRadius: 999, padding: '3px 8px', fontSize: 11, fontWeight: 750, whiteSpace: 'nowrap' }, safe: { color: '#047857', background: 'rgba(16,185,129,.14)' }, warning: { color: '#a16207', background: 'rgba(245,158,11,.16)' }, mutedBadge: { color: '#64748b', background: 'rgba(100,116,139,.14)' }, danger: { color: '#b91c1c', background: 'rgba(239,68,68,.14)' },
  small: { fontSize: 12, opacity: .7, lineHeight: 1.5, margin: '4px 0' }, notice: { padding: '12px 14px', background: 'rgba(59,130,246,.13)', borderRadius: 10 }, paidAlert: { padding: '14px', borderRadius: 12, border: '1px solid rgba(245,158,11,.4)', background: 'rgba(245,158,11,.1)', margin: '16px 0' }, error: { padding: '12px 16px', borderRadius: 10, background: 'rgba(239,68,68,.1)', border: '1px solid rgba(239,68,68,.25)', margin: '14px 0' },
  saveBar: { position: 'sticky', bottom: 12, zIndex: 4, display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '12px 16px', border: '1px solid var(--dsh-border, #94a3b8)', borderRadius: 13, background: 'var(--dsh-panel, #fff)', boxShadow: '0 12px 28px rgba(15,23,42,.18)' }, overlay: { position: 'fixed', inset: 0, zIndex: 30, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(15,23,42,.5)' }, dialog: { maxWidth: 480, padding: 24, borderRadius: 16, background: 'var(--dsh-panel, #fff)', boxShadow: '0 24px 64px rgba(15,23,42,.35)' },
}
