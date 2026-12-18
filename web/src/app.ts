import type {
  BudgetAction,
  ProfileConfig,
  QuotaRouterConfig,
  ScheduleAction,
  SourceConfig,
  SourceTier,
} from '../../src/types.ts'
import {
  PRESETS,
  simulate,
  toYaml,
  type ChainCandidateStatus,
  type FaultConfig,
  type FaultKind,
  type TraceState,
} from './simulate.ts'

type Lang = 'zh' | 'en'
type Theme = 'light' | 'dark'
type TimeMode = 'peak' | 'offpeak' | 'holiday'

const TIME_PEAK_MS = Date.parse('2026-06-15T10:00:00+08:00')
const TIME_OFFPEAK_MS = Date.parse('2026-06-15T20:00:00+08:00')
const HOLIDAY_DATE = '2026-06-15'

const TIERS: readonly SourceTier[] = [
  'free',
  'subscription',
  'unlimited',
  'quota',
  'payg',
  'paid',
  'manual',
  'emergency',
]

interface AppState {
  lang: Lang
  theme: Theme
  presetId: string
  config: QuotaRouterConfig
  message: string
  timeMode: TimeMode
  faults: Record<string, FaultConfig>
  budgetUsed: Record<string, number>
  stickySourceId: string
  copyFeedback: boolean
}

const I18N = {
  zh: {
    title: 'Quota Router Simulator',
    subtitle: '零依赖交互式多源配额路由模拟器 — 实时预览候选链、峰谷调度、故障降级与纵向升级。',
    github: 'GitHub 仓库',
    npm: 'npm 包',
    langBtn: 'EN',
    themeLight: '浅色',
    themeDark: '深色',
    presets: '预设场景',
    sourcesTitle: '成本源 (Sources)',
    addSource: '+ 添加源',
    profilesTitle: '任务画像 (Profiles)',
    addProfile: '+ 添加画像',
    scenarioTitle: '模拟场景 (Scenario)',
    messageLabel: '用户消息 (message)',
    timeModeLabel: '模拟时间 (now)',
    timePeak: '工作日高峰 (Mon 10:00 CST)',
    timeOffpeak: '工作日低谷 (Mon 20:00 CST)',
    timeHoliday: '法定节假日 (holiday override)',
    allowPaidFallback: '允许付费兜底 (allowPaidFallback)',
    sessionCacheAffinity: '会话缓存亲和 (sessionCacheAffinity)',
    notifyOnSwitch: '切换通知 (notifyOnSwitch)',
    thresholdLabel: '瞬态重试阈值 (transientFailureThreshold)',
    budgetActionLabel: '预算超限动作 (budgetAction)',
    stickySourceLabel: '粘性缓存源 (stickySourceId)',
    none: '无 (none)',
    dailyBudgetLabel: '每日 Token 预算与已用模拟 (dailyTokenBudget / used)',
    addBudget: '+ 添加预算规则',
    budgetKeyPlaceholder: 'sourceId 或 tier',
    budgetLimitPlaceholder: '上限',
    budgetUsedPlaceholder: '已用',
    moveUp: '上移',
    moveDown: '下移',
    remove: '删除',
    sourceId: '源 ID',
    provider: 'Provider',
    tier: '层级 (Tier)',
    schedulePreset: '峰谷调度',
    scheduleNone: '无 (none)',
    schedulePeak: 'cn-deepseek-peak',
    scheduleAction: '高峰动作',
    deprioritize: 'deprioritize (降权)',
    block: 'block (阻断)',
    enabled: '启用',
    faultInject: '故障注入',
    faultOk: '正常 (OK)',
    fault429: '429 限流 (RATE_LIMIT)',
    faultQuota: '额度耗尽 (QUOTA)',
    fault401: '鉴权失败 (401 AUTH)',
    fault402: '402 账户配额 (ACCOUNT_QUOTA)',
    faultContentRefused: '内容安全拒绝 (400 CONTENT_REFUSED)',
    retryAfter: 'Retry-After (秒)',
    profileId: '画像 ID',
    keywords: '匹配关键词 (逗号分隔)',
    stickyOverride: '粘性覆盖 (sticky)',
    stickyInherit: '继承全局',
    stickyOn: '强制开启',
    stickyOff: '强制关闭',
    escalateTo: '纵向升级目标 (escalateTo)',
    escalateAfter: '失败几次后升级',
    escalateKeywords: '立即升级关键词 (逗号分隔)',
    modelBySource: '各源映射模型 (modelBySource)',
    resultTitle: '路由模拟结果 (实时)',
    matchedProfile: '命中画像',
    escalatedBadge: '已纵向升级',
    noProfileMatch: '未命中任何启用的任务画像（保持默认路由）',
    finalRoute: '最终路由 (finalRoute)',
    noFinalRoute: '无可用路由 (Exhausted / Unmatched)',
    chainTitle: '候选链展开 (Candidate Chain)',
    traceTitle: '状态机轨迹 (State Trace)',
    receiptsTitle: '路由回执时间线 (Route Receipts)',
    configErrors: '配置校验错误',
    exportTitle: '导出 YAML (Export YAML)',
    copyYaml: '复制 YAML',
    copied: '已复制!',
    downloadYaml: '下载 quota-router.yaml',
    priority: '优先级',
    effPriority: '有效优先级',
    dragHint: '拖拽排序',
  },
  en: {
    title: 'Quota Router Simulator',
    subtitle: 'Interactive zero-CDN multi-source quota router simulator — live chain, peak scheduling, failover & escalation.',
    github: 'GitHub',
    npm: 'npm',
    langBtn: '中文',
    themeLight: 'Light',
    themeDark: 'Dark',
    presets: 'Presets',
    sourcesTitle: 'Cost Sources',
    addSource: '+ Add Source',
    profilesTitle: 'Task Profiles',
    addProfile: '+ Add Profile',
    scenarioTitle: 'Scenario',
    messageLabel: 'User Message',
    timeModeLabel: 'Simulated Time (now)',
    timePeak: '工作日高峰 (Mon 10:00 CST)',
    timeOffpeak: '工作日低谷 (Mon 20:00 CST)',
    timeHoliday: '法定节假日 (holiday override)',
    allowPaidFallback: 'allowPaidFallback',
    sessionCacheAffinity: 'sessionCacheAffinity',
    notifyOnSwitch: 'notifyOnSwitch',
    thresholdLabel: 'transientFailureThreshold',
    budgetActionLabel: 'budgetAction',
    stickySourceLabel: 'Sticky Source (stickySourceId)',
    none: 'None',
    dailyBudgetLabel: 'Daily Token Budget & Simulated Usage',
    addBudget: '+ Add Budget Rule',
    budgetKeyPlaceholder: 'sourceId or tier',
    budgetLimitPlaceholder: 'Limit',
    budgetUsedPlaceholder: 'Used',
    moveUp: 'Up',
    moveDown: 'Down',
    remove: 'Remove',
    sourceId: 'Source ID',
    provider: 'Provider',
    tier: 'Tier',
    schedulePreset: 'Schedule',
    scheduleNone: 'None',
    schedulePeak: 'cn-deepseek-peak',
    scheduleAction: 'Peak Action',
    deprioritize: 'deprioritize',
    block: 'block',
    enabled: 'Enabled',
    faultInject: 'Fault Injection',
    faultOk: 'OK',
    fault429: '429 Rate Limit',
    faultQuota: 'QUOTA Exhausted',
    fault401: '401 Auth Failed',
    fault402: '402 / ACCOUNT_QUOTA',
    faultContentRefused: '400 / CONTENT_REFUSED',
    retryAfter: 'Retry-After (s)',
    profileId: 'Profile ID',
    keywords: 'Keywords (comma-separated)',
    stickyOverride: 'Sticky Override',
    stickyInherit: 'Inherit',
    stickyOn: 'On',
    stickyOff: 'Off',
    escalateTo: 'escalateTo',
    escalateAfter: 'escalateAfterFailures',
    escalateKeywords: 'escalateKeywords (comma-separated)',
    modelBySource: 'modelBySource',
    resultTitle: 'Live Simulation Output',
    matchedProfile: 'Matched Profile',
    escalatedBadge: 'Escalated',
    noProfileMatch: 'No enabled profile matched this message',
    finalRoute: 'Final Route',
    noFinalRoute: 'No route available (Exhausted / Unmatched)',
    chainTitle: 'Expanded Candidate Chain',
    traceTitle: 'State-Machine Trace',
    receiptsTitle: 'Route Receipt Timeline',
    configErrors: 'Config Validation Errors',
    exportTitle: 'Export YAML',
    copyYaml: 'Copy YAML',
    copied: 'Copied!',
    downloadYaml: 'Download quota-router.yaml',
    priority: 'Priority',
    effPriority: 'Effective',
    dragHint: 'Drag to reorder',
  },
} as const

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function initialTheme(): Theme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

const firstPreset = PRESETS[0]!

const state: AppState = {
  lang: 'zh',
  theme: initialTheme(),
  presetId: firstPreset.id,
  config: cloneJson(firstPreset.config),
  message: firstPreset.message,
  timeMode: firstPreset.timeMode,
  faults: cloneJson(firstPreset.faults),
  budgetUsed: cloneJson(firstPreset.budgetUsed),
  stickySourceId: firstPreset.stickySourceId ?? '',
  copyFeedback: false,
}

function applyTheme(): void {
  document.documentElement.setAttribute('data-theme', state.theme)
}

function getEffectiveConfigForSimulation(): QuotaRouterConfig {
  const cfg = cloneJson(state.config)
  if (state.timeMode === 'holiday' && cfg.sources !== undefined) {
    for (const src of cfg.sources) {
      if (src.schedule?.preset === 'cn-deepseek-peak') {
        const existing = src.schedule.holidays ?? []
        if (!existing.includes(HOLIDAY_DATE)) {
          src.schedule.holidays = [...existing, HOLIDAY_DATE]
        }
      }
    }
  }
  return cfg
}

function getSimulatedNow(): number {
  return state.timeMode === 'offpeak' ? TIME_OFFPEAK_MS : TIME_PEAK_MS
}

function renumberSources(sources: SourceConfig[]): void {
  sources.forEach((src, index) => {
    src.priority = index + 1
  })
}

function parseKeywords(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | boolean | number | undefined>,
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (attrs !== undefined) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === false) continue
      if (v === true) {
        node.setAttribute(k, '')
      } else {
        node.setAttribute(k, String(v))
      }
    }
  }
  for (const child of children) {
    node.append(typeof child === 'string' ? document.createTextNode(child) : child)
  }
  return node
}

function statusBadgeClass(status: ChainCandidateStatus): string {
  switch (status) {
    case 'auto':
      return 'badge badge-ok'
    case 'peak-deprioritized':
      return 'badge badge-warn'
    case 'peak-blocked':
    case 'budget-blocked':
    case 'cooling-down':
      return 'badge badge-err'
    case 'skipped-paid':
    case 'manual':
    case 'disabled':
      return 'badge badge-muted'
  }
}

function traceDotClass(traceState: TraceState): string {
  switch (traceState) {
    case 'Healthy':
    case 'Completed':
      return 'stepper-dot ok'
    case 'Retrying':
    case 'HorizontalFallback':
      return 'stepper-dot warn'
    case 'Cooldown':
    case 'Exhausted':
      return 'stepper-dot err'
    case 'VerticalEscalation':
      return 'stepper-dot purple'
  }
}

function receiptBadgeClass(eventType: string): string {
  switch (eventType) {
    case 'selected':
    case 'completed':
      return 'badge badge-ok'
    case 'retried':
    case 'fallback':
      return 'badge badge-warn'
    case 'cooldown':
    case 'failed':
    case 'refused':
      return 'badge badge-err'
    case 'escalated':
      return 'badge badge-purple'
    default:
      return 'badge badge-info'
  }
}

let dragSourceIndex: number | null = null

function renderSourcesCard(): HTMLElement {
  const t = I18N[state.lang]
  const sources = state.config.sources ?? []
  const list = el('div', { class: 'item-list' })

  sources.forEach((src, index) => {
    const box = el('div', {
      class: 'item-box',
      draggable: 'true',
      'data-index': index,
    })

    box.addEventListener('dragstart', (e) => {
      dragSourceIndex = index
      box.classList.add('dragging')
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', String(index))
      }
    })
    box.addEventListener('dragend', () => {
      dragSourceIndex = null
      box.classList.remove('dragging')
    })
    box.addEventListener('dragover', (e) => {
      e.preventDefault()
      if (dragSourceIndex !== null && dragSourceIndex !== index) {
        box.classList.add('drag-over')
      }
    })
    box.addEventListener('dragleave', () => {
      box.classList.remove('drag-over')
    })
    box.addEventListener('drop', (e) => {
      e.preventDefault()
      box.classList.remove('drag-over')
      if (dragSourceIndex === null || dragSourceIndex === index) return
      const arr = state.config.sources ?? []
      const [moved] = arr.splice(dragSourceIndex, 1)
      if (moved !== undefined) {
        arr.splice(index, 0, moved)
        renumberSources(arr)
        dragSourceIndex = null
        renderAll()
      }
    })

    const headLeft = el(
      'div',
      { style: 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;' },
      el('span', { class: 'drag-handle', title: t.dragHint, 'aria-label': t.dragHint }, '⋮⋮'),
      el('span', { class: 'priority-pill', title: t.priority }, `#${src.priority}`),
      el('strong', {}, src.id || '(unnamed)'),
    )

    const upBtn = el('button', {
      type: 'button',
      class: 'btn btn-sm',
      disabled: index === 0,
      'aria-label': `${t.moveUp} ${src.id}`,
    }, '↑')
    upBtn.addEventListener('click', () => {
      const arr = state.config.sources ?? []
      if (index <= 0) return
      const tmp = arr[index - 1]!
      arr[index - 1] = arr[index]!
      arr[index] = tmp
      renumberSources(arr)
      renderAll()
    })

    const downBtn = el('button', {
      type: 'button',
      class: 'btn btn-sm',
      disabled: index === sources.length - 1,
      'aria-label': `${t.moveDown} ${src.id}`,
    }, '↓')
    downBtn.addEventListener('click', () => {
      const arr = state.config.sources ?? []
      if (index >= arr.length - 1) return
      const tmp = arr[index + 1]!
      arr[index + 1] = arr[index]!
      arr[index] = tmp
      renumberSources(arr)
      renderAll()
    })

    const removeBtn = el('button', {
      type: 'button',
      class: 'btn btn-sm btn-danger',
      disabled: sources.length <= 1,
      'aria-label': `${t.remove} ${src.id}`,
    }, t.remove)
    removeBtn.addEventListener('click', () => {
      const arr = state.config.sources ?? []
      const removed = arr.splice(index, 1)[0]
      renumberSources(arr)
      if (removed !== undefined) {
        delete state.faults[removed.id]
        for (const prof of state.config.profiles ?? []) {
          delete prof.modelBySource[removed.id]
        }
      }
      renderAll()
    })

    const headRight = el(
      'div',
      { style: 'display:flex;align-items:center;gap:4px;' },
      upBtn,
      downBtn,
      removeBtn,
    )

    box.append(el('div', { class: 'item-box-head' }, headLeft, headRight))

    // Fields grid
    const idInput = el('input', { type: 'text', value: src.id, 'aria-label': t.sourceId })
    idInput.addEventListener('change', () => {
      const oldId = src.id
      const nextId = idInput.value.trim()
      if (nextId.length === 0) return
      src.id = nextId
      if (oldId !== nextId) {
        if (state.faults[oldId] !== undefined) {
          state.faults[nextId] = state.faults[oldId]
          delete state.faults[oldId]
        }
        for (const prof of state.config.profiles ?? []) {
          if (Object.prototype.hasOwnProperty.call(prof.modelBySource, oldId)) {
            prof.modelBySource[nextId] = prof.modelBySource[oldId]!
            delete prof.modelBySource[oldId]
          }
        }
      }
      renderAll()
    })

    const providerInput = el('input', { type: 'text', value: src.provider, 'aria-label': t.provider })
    providerInput.addEventListener('input', () => {
      src.provider = providerInput.value
      renderOutputAndYaml()
    })

    const tierSelect = el('select', { 'aria-label': t.tier })
    for (const tierVal of TIERS) {
      const opt = el('option', { value: tierVal, selected: src.tier === tierVal }, tierVal)
      tierSelect.append(opt)
    }
    tierSelect.addEventListener('change', () => {
      src.tier = tierSelect.value as SourceTier
      renderOutputAndYaml()
    })

    const schedPreset = src.schedule?.preset === 'cn-deepseek-peak' ? 'cn-deepseek-peak' : 'none'
    const schedSelect = el('select', { 'aria-label': t.schedulePreset })
    schedSelect.append(
      el('option', { value: 'none', selected: schedPreset === 'none' }, t.scheduleNone),
      el('option', { value: 'cn-deepseek-peak', selected: schedPreset === 'cn-deepseek-peak' }, t.schedulePeak),
    )
    schedSelect.addEventListener('change', () => {
      if (schedSelect.value === 'none') {
        delete src.schedule
      } else {
        src.schedule = {
          preset: 'cn-deepseek-peak',
          action: src.schedule?.action ?? 'deprioritize',
        }
      }
      renderAll()
    })

    const actionSelect = el('select', {
      'aria-label': t.scheduleAction,
      disabled: schedPreset === 'none',
    })
    const curAction = src.schedule?.action ?? 'deprioritize'
    actionSelect.append(
      el('option', { value: 'deprioritize', selected: curAction === 'deprioritize' }, t.deprioritize),
      el('option', { value: 'block', selected: curAction === 'block' }, t.block),
    )
    actionSelect.addEventListener('change', () => {
      if (src.schedule !== undefined) {
        src.schedule.action = actionSelect.value as ScheduleAction
        renderOutputAndYaml()
      }
    })

    const enabledCheckbox = el('input', {
      type: 'checkbox',
      checked: src.enabled !== false,
      'aria-label': `${t.enabled} ${src.id}`,
    })
    enabledCheckbox.addEventListener('change', () => {
      src.enabled = enabledCheckbox.checked
      renderOutputAndYaml()
    })

    const grid = el(
      'div',
      { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.sourceId), idInput),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.provider), providerInput),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.tier), tierSelect),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.schedulePreset), schedSelect),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.scheduleAction), actionSelect),
      el(
        'label',
        { class: 'checkbox-label', style: 'align-self:end;padding-bottom:4px;' },
        enabledCheckbox,
        el('span', {}, t.enabled),
      ),
    )
    box.append(grid)

    // Fault injector row
    const curFault = state.faults[src.id] ?? { kind: 'ok' }
    const faultSelect = el('select', { 'aria-label': `${t.faultInject} ${src.id}` })
    faultSelect.append(
      el('option', { value: 'ok', selected: curFault.kind === 'ok' }, t.faultOk),
      el('option', { value: 'rate_limit', selected: curFault.kind === 'rate_limit' }, t.fault429),
      el('option', { value: 'quota', selected: curFault.kind === 'quota' }, t.faultQuota),
      el('option', { value: 'auth', selected: curFault.kind === 'auth' }, t.fault401),
      el('option', { value: '402', selected: curFault.kind === '402' }, t.fault402),
      el('option', { value: 'content_refused', selected: curFault.kind === 'content_refused' }, t.faultContentRefused),
    )
    faultSelect.addEventListener('change', () => {
      const kind = faultSelect.value as FaultKind
      const prev = state.faults[src.id]
      state.faults[src.id] = {
        kind,
        ...(kind === 'rate_limit' && prev?.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: prev.retryAfterSeconds }
          : {}),
      }
      renderAll()
    })

    const faultRow = el('div', { class: 'fault-row' }, el('label', {}, `${t.faultInject}:`), faultSelect)

    if (curFault.kind === 'rate_limit') {
      const retryInput = el('input', {
        type: 'number',
        min: '0',
        step: '1',
        placeholder: '60',
        value: curFault.retryAfterSeconds !== undefined ? String(curFault.retryAfterSeconds) : '',
        'aria-label': `${t.retryAfter} ${src.id}`,
      })
      retryInput.addEventListener('input', () => {
        const num = Number(retryInput.value)
        const target = state.faults[src.id] ?? { kind: 'rate_limit' }
        if (retryInput.value.trim() !== '' && Number.isFinite(num) && num > 0) {
          target.retryAfterSeconds = num
        } else {
          delete target.retryAfterSeconds
        }
        state.faults[src.id] = target
        renderOutputAndYaml()
      })
      faultRow.append(el('label', {}, t.retryAfter), retryInput)
    }

    box.append(faultRow)
    list.append(box)
  })

  const addBtn = el('button', { type: 'button', class: 'btn btn-sm' }, t.addSource)
  addBtn.addEventListener('click', () => {
    const arr = state.config.sources ?? (state.config.sources = [])
    const newId = `source-${arr.length + 1}`
    arr.push({
      id: newId,
      provider: 'openai',
      tier: 'subscription',
      priority: arr.length + 1,
      enabled: true,
    })
    for (const prof of state.config.profiles ?? []) {
      prof.modelBySource[newId] = 'gpt-4o-mini'
    }
    renderAll()
  })

  return el(
    'section',
    { class: 'card' },
    el('div', { class: 'card-header' }, el('h2', { class: 'card-title' }, t.sourcesTitle), addBtn),
    list,
  )
}

function renderProfilesCard(): HTMLElement {
  const t = I18N[state.lang]
  const profiles = state.config.profiles ?? []
  const sources = state.config.sources ?? []
  const list = el('div', { class: 'item-list' })

  profiles.forEach((prof: ProfileConfig, index: number) => {
    const box = el('div', { class: 'item-box' })

    const removeBtn = el('button', {
      type: 'button',
      class: 'btn btn-sm btn-danger',
      disabled: profiles.length <= 1,
      'aria-label': `${t.remove} ${prof.id}`,
    }, t.remove)
    removeBtn.addEventListener('click', () => {
      const arr = state.config.profiles ?? []
      arr.splice(index, 1)
      renderAll()
    })

    box.append(
      el(
        'div',
        { class: 'item-box-head' },
        el('strong', {}, prof.id || '(unnamed)'),
        removeBtn,
      ),
    )

    const idInput = el('input', { type: 'text', value: prof.id, 'aria-label': t.profileId })
    idInput.addEventListener('change', () => {
      prof.id = idInput.value.trim()
      renderAll()
    })

    const kwInput = el('input', {
      type: 'text',
      value: prof.keywords.join(', '),
      'aria-label': t.keywords,
    })
    kwInput.addEventListener('input', () => {
      prof.keywords = parseKeywords(kwInput.value)
      renderOutputAndYaml()
    })

    const stickySelect = el('select', { 'aria-label': t.stickyOverride })
    const stickyVal = prof.sticky === undefined ? 'inherit' : prof.sticky ? 'on' : 'off'
    stickySelect.append(
      el('option', { value: 'inherit', selected: stickyVal === 'inherit' }, t.stickyInherit),
      el('option', { value: 'on', selected: stickyVal === 'on' }, t.stickyOn),
      el('option', { value: 'off', selected: stickyVal === 'off' }, t.stickyOff),
    )
    stickySelect.addEventListener('change', () => {
      if (stickySelect.value === 'inherit') {
        delete prof.sticky
      } else {
        prof.sticky = stickySelect.value === 'on'
      }
      renderOutputAndYaml()
    })

    const escalateSelect = el('select', { 'aria-label': t.escalateTo })
    escalateSelect.append(el('option', { value: '', selected: !prof.escalateTo }, t.none))
    for (const other of profiles) {
      if (other.id === prof.id) continue
      escalateSelect.append(
        el('option', { value: other.id, selected: prof.escalateTo === other.id }, other.id),
      )
    }
    escalateSelect.addEventListener('change', () => {
      if (escalateSelect.value === '') {
        delete prof.escalateTo
      } else {
        prof.escalateTo = escalateSelect.value
      }
      renderOutputAndYaml()
    })

    const escAfterInput = el('input', {
      type: 'number',
      min: '1',
      step: '1',
      value: String(prof.escalateAfterFailures ?? 2),
      'aria-label': t.escalateAfter,
    })
    escAfterInput.addEventListener('input', () => {
      const val = Number(escAfterInput.value)
      if (Number.isSafeInteger(val) && val >= 1) {
        prof.escalateAfterFailures = val
      }
      renderOutputAndYaml()
    })

    const escKwInput = el('input', {
      type: 'text',
      value: (prof.escalateKeywords ?? []).join(', '),
      'aria-label': t.escalateKeywords,
    })
    escKwInput.addEventListener('input', () => {
      const listVal = parseKeywords(escKwInput.value)
      if (listVal.length === 0) {
        delete prof.escalateKeywords
      } else {
        prof.escalateKeywords = listVal
      }
      renderOutputAndYaml()
    })

    box.append(
      el(
        'div',
        { class: 'form-grid' },
        el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.profileId), idInput),
        el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.keywords), kwInput),
        el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.stickyOverride), stickySelect),
        el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.escalateTo), escalateSelect),
        el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.escalateAfter), escAfterInput),
        el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.escalateKeywords), escKwInput),
      ),
    )

    // modelBySource editor
    const mapGrid = el('div', { class: 'model-map-grid' })
    for (const src of sources) {
      const rawVal = prof.modelBySource[src.id]
      const modelStr = typeof rawVal === 'string' ? rawVal : rawVal?.model ?? ''
      const modelInput = el('input', {
        type: 'text',
        value: modelStr,
        placeholder: '(unmapped)',
        'aria-label': `${src.id} model`,
      })
      modelInput.addEventListener('input', () => {
        const trimmed = modelInput.value.trim()
        if (trimmed.length === 0) {
          delete prof.modelBySource[src.id]
        } else {
          prof.modelBySource[src.id] = trimmed
        }
        renderOutputAndYaml()
      })
      mapGrid.append(
        el('label', { class: 'field' }, el('span', { class: 'field-label' }, src.id), modelInput),
      )
    }
    box.append(
      el('div', { class: 'field' }, el('span', { class: 'field-label' }, t.modelBySource), mapGrid),
    )

    list.append(box)
  })

  const addBtn = el('button', { type: 'button', class: 'btn btn-sm' }, t.addProfile)
  addBtn.addEventListener('click', () => {
    const arr = state.config.profiles ?? (state.config.profiles = [])
    const modelBySource: Record<string, string> = {}
    for (const src of sources) {
      modelBySource[src.id] = 'deepseek-chat'
    }
    arr.push({
      id: `profile-${arr.length + 1}`,
      enabled: true,
      keywords: ['task'],
      modelBySource,
    })
    renderAll()
  })

  return el(
    'section',
    { class: 'card' },
    el('div', { class: 'card-header' }, el('h2', { class: 'card-title' }, t.profilesTitle), addBtn),
    list,
  )
}

function renderScenarioCard(): HTMLElement {
  const t = I18N[state.lang]
  const sources = state.config.sources ?? []

  const msgInput = el('input', {
    type: 'text',
    value: state.message,
    'aria-label': t.messageLabel,
  })
  msgInput.addEventListener('input', () => {
    state.message = msgInput.value
    renderOutputAndYaml()
  })

  const timeModes: Array<{ value: TimeMode; label: string }> = [
    { value: 'peak', label: t.timePeak },
    { value: 'offpeak', label: t.timeOffpeak },
    { value: 'holiday', label: t.timeHoliday },
  ]
  const radioGroup = el('div', { class: 'radio-group', role: 'radiogroup', 'aria-label': t.timeModeLabel })
  for (const mode of timeModes) {
    const radio = el('input', {
      type: 'radio',
      name: 'time-mode',
      value: mode.value,
      checked: state.timeMode === mode.value,
    })
    radio.addEventListener('change', () => {
      if (radio.checked) {
        state.timeMode = mode.value
        renderOutputAndYaml()
      }
    })
    radioGroup.append(el('label', { class: 'radio-pill' }, radio, el('span', {}, mode.label)))
  }

  const paidToggle = el('input', {
    type: 'checkbox',
    checked: state.config.allowPaidFallback === true,
  })
  paidToggle.addEventListener('change', () => {
    state.config.allowPaidFallback = paidToggle.checked
    renderOutputAndYaml()
  })

  const stickyToggle = el('input', {
    type: 'checkbox',
    checked: state.config.sessionCacheAffinity === true,
  })
  stickyToggle.addEventListener('change', () => {
    state.config.sessionCacheAffinity = stickyToggle.checked
    renderOutputAndYaml()
  })

  const notifyToggle = el('input', {
    type: 'checkbox',
    checked: state.config.notifyOnSwitch === true,
  })
  notifyToggle.addEventListener('change', () => {
    state.config.notifyOnSwitch = notifyToggle.checked
    renderOutputAndYaml()
  })

  const thresholdInput = el('input', {
    type: 'number',
    min: '1',
    step: '1',
    value: String(state.config.transientFailureThreshold ?? 2),
    'aria-label': t.thresholdLabel,
  })
  thresholdInput.addEventListener('input', () => {
    const val = Number(thresholdInput.value)
    if (Number.isSafeInteger(val) && val >= 1) {
      state.config.transientFailureThreshold = val
    }
    renderOutputAndYaml()
  })

  const budgetActionSelect = el('select', { 'aria-label': t.budgetActionLabel })
  const curBudgetAction = state.config.budgetAction ?? 'block'
  budgetActionSelect.append(
    el('option', { value: 'block', selected: curBudgetAction === 'block' }, 'block'),
    el('option', { value: 'warn', selected: curBudgetAction === 'warn' }, 'warn'),
  )
  budgetActionSelect.addEventListener('change', () => {
    state.config.budgetAction = budgetActionSelect.value as BudgetAction
    renderOutputAndYaml()
  })

  const stickySourceSelect = el('select', { 'aria-label': t.stickySourceLabel })
  stickySourceSelect.append(el('option', { value: '', selected: state.stickySourceId === '' }, t.none))
  for (const src of sources) {
    stickySourceSelect.append(
      el('option', { value: src.id, selected: state.stickySourceId === src.id }, src.id),
    )
  }
  stickySourceSelect.addEventListener('change', () => {
    state.stickySourceId = stickySourceSelect.value
    renderOutputAndYaml()
  })

  // Budget rows
  const budgetEntries = Object.entries(state.config.dailyTokenBudget ?? {})
  const budgetRows = el('div', { class: 'budget-rows' })
  for (const [key, limit] of budgetEntries) {
    const keyInput = el('input', {
      type: 'text',
      value: key,
      placeholder: t.budgetKeyPlaceholder,
      'aria-label': t.budgetKeyPlaceholder,
    })
    keyInput.addEventListener('change', () => {
      const nextKey = keyInput.value.trim()
      if (!nextKey || nextKey === key) return
      const map = state.config.dailyTokenBudget ?? (state.config.dailyTokenBudget = {})
      map[nextKey] = map[key] ?? limit
      delete map[key]
      if (state.budgetUsed[key] !== undefined) {
        state.budgetUsed[nextKey] = state.budgetUsed[key]
        delete state.budgetUsed[key]
      }
      renderAll()
    })

    const limitInput = el('input', {
      type: 'number',
      min: '0',
      step: '1000',
      value: String(limit),
      placeholder: t.budgetLimitPlaceholder,
      'aria-label': `${key} ${t.budgetLimitPlaceholder}`,
    })
    limitInput.addEventListener('input', () => {
      const val = Number(limitInput.value)
      if (Number.isFinite(val) && val >= 0) {
        const map = state.config.dailyTokenBudget ?? (state.config.dailyTokenBudget = {})
        map[key] = Math.floor(val)
        renderOutputAndYaml()
      }
    })

    const usedInput = el('input', {
      type: 'number',
      min: '0',
      step: '1000',
      value: String(state.budgetUsed[key] ?? 0),
      placeholder: t.budgetUsedPlaceholder,
      'aria-label': `${key} ${t.budgetUsedPlaceholder}`,
    })
    usedInput.addEventListener('input', () => {
      const val = Number(usedInput.value)
      if (Number.isFinite(val) && val >= 0) {
        state.budgetUsed[key] = Math.floor(val)
        renderOutputAndYaml()
      }
    })

    const delBtn = el('button', { type: 'button', class: 'btn btn-sm btn-danger' }, t.remove)
    delBtn.addEventListener('click', () => {
      if (state.config.dailyTokenBudget !== undefined) {
        delete state.config.dailyTokenBudget[key]
      }
      delete state.budgetUsed[key]
      renderAll()
    })

    budgetRows.append(el('div', { class: 'budget-row' }, keyInput, limitInput, usedInput, delBtn))
  }

  const addBudgetBtn = el('button', { type: 'button', class: 'btn btn-sm' }, t.addBudget)
  addBudgetBtn.addEventListener('click', () => {
    const map = state.config.dailyTokenBudget ?? (state.config.dailyTokenBudget = {})
    const defaultKey = sources[0]?.id ?? 'subscription'
    const uniqueKey = map[defaultKey] === undefined ? defaultKey : `source-${Object.keys(map).length + 1}`
    map[uniqueKey] = 100_000
    renderAll()
  })

  return el(
    'section',
    { class: 'card' },
    el('h2', { class: 'card-title' }, t.scenarioTitle),
    el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.messageLabel), msgInput),
    el('div', { class: 'field' }, el('span', { class: 'field-label' }, t.timeModeLabel), radioGroup),
    el(
      'div',
      { class: 'toggle-grid' },
      el('label', { class: 'checkbox-label' }, paidToggle, el('span', {}, t.allowPaidFallback)),
      el('label', { class: 'checkbox-label' }, stickyToggle, el('span', {}, t.sessionCacheAffinity)),
      el('label', { class: 'checkbox-label' }, notifyToggle, el('span', {}, t.notifyOnSwitch)),
    ),
    el(
      'div',
      { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.thresholdLabel), thresholdInput),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.budgetActionLabel), budgetActionSelect),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, t.stickySourceLabel), stickySourceSelect),
    ),
    el(
      'div',
      { class: 'field' },
      el(
        'div',
        { class: 'card-header' },
        el('span', { class: 'field-label' }, t.dailyBudgetLabel),
        addBudgetBtn,
      ),
      budgetRows,
    ),
  )
}

function renderRightColumn(): HTMLElement {
  const t = I18N[state.lang]
  const simConfig = getEffectiveConfigForSimulation()
  const result = simulate({
    config: simConfig,
    message: state.message,
    now: getSimulatedNow(),
    faults: state.faults,
    budgetUsed: state.budgetUsed,
    ...(state.stickySourceId ? { stickySourceId: state.stickySourceId } : {}),
  })

  const card = el('section', { class: 'card', 'aria-live': 'polite' }, el('h2', { class: 'card-title' }, t.resultTitle))

  if (result.errors.length > 0) {
    const errList = el('ul')
    for (const err of result.errors) {
      errList.append(el('li', {}, err))
    }
    card.append(
      el('div', { class: 'error-box', role: 'alert' }, el('strong', {}, t.configErrors), errList),
    )
    return card
  }

  // Matched profile + escalation badges
  const summaryRow = el('div', { class: 'summary-row' })
  if (result.profileId !== undefined) {
    summaryRow.append(
      el('span', { class: 'badge badge-info' }, `${t.matchedProfile}: ${result.profileId}`),
    )
    if (result.escalatedFrom !== undefined) {
      summaryRow.append(
        el('span', { class: 'badge badge-purple' }, `${t.escalatedBadge}: ${result.escalatedFrom} -> ${result.profileId}`),
      )
    }
  } else {
    summaryRow.append(el('span', { class: 'badge badge-muted' }, t.noProfileMatch))
  }
  card.append(summaryRow)

  // Final route
  card.append(
    el(
      'div',
      { class: 'field' },
      el('span', { class: 'field-label' }, t.finalRoute),
      el(
        'div',
        { class: 'final-route-box' },
        result.finalRoute ?? t.noFinalRoute,
      ),
    ),
  )

  // Candidate chain
  const chainBox = el('div', { class: 'chain-list' })
  if (result.chain.length === 0) {
    chainBox.append(el('p', { class: 'empty-hint' }, '—'))
  } else {
    for (const item of result.chain) {
      const prioText = item.effectivePriority === item.priority
        ? `p${item.priority}`
        : `p${item.priority} -> p${item.effectivePriority}`
      chainBox.append(
        el(
          'div',
          { class: 'chain-row' },
          el(
            'div',
            { class: 'chain-main' },
            el('span', { class: 'chain-source' }, `${item.sourceId} (${item.tier})`),
            el('span', { class: 'chain-route' }, `${item.provider}/${item.model}`),
          ),
          el(
            'div',
            { class: 'chain-meta' },
            el('span', { class: 'badge badge-muted', title: t.effPriority }, prioText),
            el('span', { class: statusBadgeClass(item.status) }, item.status),
          ),
        ),
      )
    }
  }
  card.append(el('div', { class: 'field' }, el('span', { class: 'field-label' }, t.chainTitle), chainBox))

  // State-machine trace stepper
  const stepper = el('ol', { class: 'stepper' })
  if (result.trace.length === 0) {
    stepper.append(el('li', { class: 'empty-hint' }, '—'))
  } else {
    for (const step of result.trace) {
      stepper.append(
        el(
          'li',
          { class: 'stepper-item' },
          el('span', { class: traceDotClass(step.state), 'aria-hidden': 'true' }),
          el(
            'div',
            { class: 'stepper-head' },
            el('span', {}, step.state),
            ...(step.sourceId ? [el('span', { class: 'badge badge-muted mono' }, step.sourceId)] : []),
          ),
          el('div', { class: 'stepper-detail' }, step.detail),
        ),
      )
    }
  }
  card.append(el('div', { class: 'field' }, el('span', { class: 'field-label' }, t.traceTitle), stepper))

  // Route Receipt timeline
  const receiptList = el('ul', { class: 'receipt-list' })
  if (result.receipts.length === 0) {
    receiptList.append(el('li', { class: 'empty-hint' }, '—'))
  } else {
    for (const r of result.receipts) {
      receiptList.append(
        el(
          'li',
          { class: 'receipt-item' },
          el('span', { class: receiptBadgeClass(r.eventType) }, r.eventType),
          el('span', { class: 'mono' }, r.profileId),
          ...(r.route ? [el('span', { class: 'mono' }, r.route)] : []),
          ...(r.failureCode ? [el('span', { class: 'badge badge-err' }, r.failureCode)] : []),
          ...(r.cooldownMs !== undefined ? [el('span', { class: 'badge badge-muted' }, `${Math.round(r.cooldownMs / 1000)}s`)] : []),
        ),
      )
    }
  }
  card.append(el('div', { class: 'field' }, el('span', { class: 'field-label' }, t.receiptsTitle), receiptList))

  return card
}

function renderYamlCard(): HTMLElement {
  const t = I18N[state.lang]
  const yamlText = toYaml(state.config)

  const copyBtn = el('button', { type: 'button', class: 'btn btn-sm btn-primary' }, state.copyFeedback ? t.copied : t.copyYaml)
  copyBtn.addEventListener('click', () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(yamlText).then(() => {
        state.copyFeedback = true
        renderYamlOnly()
        window.setTimeout(() => {
          state.copyFeedback = false
          renderYamlOnly()
        }, 1600)
      })
    }
  })

  const downloadBtn = el('button', { type: 'button', class: 'btn btn-sm' }, t.downloadYaml)
  downloadBtn.addEventListener('click', () => {
    const blob = new Blob([yamlText], { type: 'text/yaml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = el('a', { href: url, download: 'quota-router.yaml' })
    document.body.append(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  })

  return el(
    'section',
    { class: 'card' },
    el(
      'div',
      { class: 'card-header' },
      el('h2', { class: 'card-title' }, t.exportTitle),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;' }, copyBtn, downloadBtn),
    ),
    el('pre', { class: 'yaml-pre' }, yamlText),
  )
}

function renderHeader(): HTMLElement {
  const t = I18N[state.lang]

  const langBtn = el('button', {
    type: 'button',
    class: 'btn btn-sm',
    'aria-label': 'Toggle language',
  }, t.langBtn)
  langBtn.addEventListener('click', () => {
    state.lang = state.lang === 'zh' ? 'en' : 'zh'
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en'
    renderAll()
  })

  const themeBtn = el('button', {
    type: 'button',
    class: 'btn btn-sm',
    'aria-label': 'Toggle theme',
  }, state.theme === 'dark' ? t.themeLight : t.themeDark)
  themeBtn.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark'
    applyTheme()
    renderAll()
  })

  const headerTop = el(
    'div',
    { class: 'header-top' },
    el(
      'div',
      { class: 'header-title-wrap' },
      el('h1', {}, t.title),
      el('p', { class: 'header-subtitle' }, t.subtitle),
    ),
    el(
      'div',
      { class: 'header-actions' },
      el('a', {
        class: 'ext-link',
        href: 'https://github.com/Liyuk/dsh-quota-router',
        target: '_blank',
        rel: 'noopener noreferrer',
      }, t.github),
      el('a', {
        class: 'ext-link',
        href: 'https://www.npmjs.com/package/@liyuk/dsh-quota-router',
        target: '_blank',
        rel: 'noopener noreferrer',
      }, t.npm),
      langBtn,
      themeBtn,
    ),
  )

  const presetBar = el('div', { class: 'preset-bar' }, el('span', { class: 'preset-label' }, `${t.presets}:`))
  for (const preset of PRESETS) {
    const label = state.lang === 'zh' ? preset.nameZh : preset.name
    const btn = el('button', {
      type: 'button',
      class: `preset-btn${state.presetId === preset.id ? ' active' : ''}`,
      title: state.lang === 'zh' ? preset.descriptionZh : preset.description,
    }, label)
    btn.addEventListener('click', () => {
      state.presetId = preset.id
      state.config = cloneJson(preset.config)
      state.message = preset.message
      state.timeMode = preset.timeMode
      state.faults = cloneJson(preset.faults)
      state.budgetUsed = cloneJson(preset.budgetUsed)
      state.stickySourceId = preset.stickySourceId ?? ''
      renderAll()
    })
    presetBar.append(btn)
  }

  return el('header', { class: 'app-header' }, headerTop, presetBar)
}

let rightSlot: HTMLElement | null = null
let yamlSlot: HTMLElement | null = null

function renderOutputAndYaml(): void {
  if (rightSlot !== null) {
    rightSlot.replaceChildren(renderRightColumn())
  }
  renderYamlOnly()
}

function renderYamlOnly(): void {
  if (yamlSlot !== null) {
    const nextYaml = renderYamlCard()
    yamlSlot.replaceChildren(...Array.from(nextYaml.childNodes))
  }
}

function renderAll(): void {
  const root = document.getElementById('app')
  if (root === null) return

  const colLeft = el(
    'div',
    { class: 'col-left' },
    renderSourcesCard(),
    renderProfilesCard(),
    renderScenarioCard(),
  )

  rightSlot = el('div', { class: 'col-right' })
  const rightCard = renderRightColumn()
  rightSlot.append(rightCard)

  yamlSlot = renderYamlCard()

  const shell = el(
    'div',
    { class: 'app-shell' },
    renderHeader(),
    el('main', { class: 'main-grid' }, colLeft, rightSlot),
    yamlSlot,
  )

  root.replaceChildren(shell)
}

applyTheme()
if (typeof document !== 'undefined') {
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en'
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderAll)
  } else {
    renderAll()
  }
}
