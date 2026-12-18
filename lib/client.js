window.__ModuleLoader__.load({ id: "@liyuk/dsh-quota-router", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
var __quotaFactories = {"./catalog": (module, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadLocalCatalog = loadLocalCatalog;
exports.groupFor = groupFor;
exports.modelFor = modelFor;
async function loadLocalCatalog(remote) {
    const [providersResult, configurableResult] = await Promise.all([
        remote.llm.listProviders(),
        remote.llm.listConfigurableProviders(),
    ]);
    if (!providersResult.ok)
        throw new Error(providersResult.error.message ?? 'llm.listProviders failed');
    if (!configurableResult.ok)
        throw new Error(configurableResult.error.message ?? 'llm.listConfigurableProviders failed');
    const activeIds = new Set(providersResult.value.map((provider) => provider.id));
    const seen = new Set();
    const providers = configurableResult.value.map((provider) => {
        seen.add(provider.provider);
        return {
            provider: provider.provider,
            displayName: provider.displayName,
            active: activeIds.has(provider.provider),
            ...(provider.declared === undefined ? {} : { declared: provider.declared }),
        };
    });
    for (const provider of providersResult.value) {
        if (seen.has(provider.id))
            continue;
        providers.push({
            provider: provider.id,
            displayName: provider.name,
            active: true,
        });
    }
    return { providers, groups: [], failures: [] };
}
function groupFor(catalog, provider) {
    return catalog?.groups.find((group) => group.id === provider);
}
function modelFor(catalog, provider, model) {
    return groupFor(catalog, provider)?.models.find((candidate) => candidate.id === model);
}
},
"./SettingsStyles": (module, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.installQuotaRouterStyles = installQuotaRouterStyles;
const STYLE_ID = '@liyuk/dsh-quota-router/settings';
const CSS = `
[data-quota-router-settings], [data-quota-router-settings] * { box-sizing: border-box; }
[data-quota-router-settings].quota-page { width: 100%; min-width: 0; flex: 1 1 auto; container: quota-page / inline-size; }
[data-quota-router-settings] { color-scheme: light dark; --quota-accent: #2563eb; --quota-accent-strong: #1d4ed8; --quota-surface: var(--dsh-panel, light-dark(#ffffff, #232324)); --quota-surface-muted: color-mix(in srgb, var(--quota-surface) 92%, var(--dsh-bg, light-dark(#f8fafc, #171717))); --quota-border: var(--dsh-border, light-dark(#d7dee8, rgba(255, 255, 255, 0.14))); --quota-text: var(--dsh-fg, light-dark(#172033, #f1f5f9)); --quota-muted: color-mix(in srgb, var(--quota-text) 64%, transparent); color: var(--quota-text); }
[data-quota-router-settings] input, [data-quota-router-settings] select { width: 100%; min-height: 42px; padding: 9px 11px; border: 1px solid var(--quota-border); border-radius: 9px; color: inherit; background: var(--dsh-input, light-dark(#ffffff, #1b1c1e)); font: inherit; transition: border-color 140ms ease, box-shadow 140ms ease, background 140ms ease; }
[data-quota-router-settings] input::placeholder { color: var(--quota-muted); }
[data-quota-router-settings] input:hover:not(:disabled), [data-quota-router-settings] select:hover:not(:disabled) { border-color: color-mix(in srgb, var(--quota-accent) 48%, var(--quota-border)); }
[data-quota-router-settings] input:focus-visible, [data-quota-router-settings] select:focus-visible, [data-quota-router-settings] button:focus-visible { outline: 3px solid color-mix(in srgb, var(--quota-accent) 28%, transparent); outline-offset: 2px; border-color: var(--quota-accent); }
[data-quota-router-settings] input[type='checkbox'] { width: 18px; min-height: 18px; height: 18px; padding: 0; accent-color: var(--quota-accent); flex: 0 0 auto; }
[data-quota-router-settings] input:disabled, [data-quota-router-settings] select:disabled { cursor: not-allowed; opacity: .58; background: color-mix(in srgb, var(--quota-surface-muted) 72%, transparent); }
[data-quota-router-settings] button { min-height: 40px; }
[data-quota-router-settings] code { overflow-wrap: anywhere; font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace); }
[data-quota-router-settings] h2, [data-quota-router-settings] h3, [data-quota-router-settings] p { text-wrap: pretty; }
[data-quota-router-settings] h2, [data-quota-router-settings] h3 { line-height: 1.25; }
[data-quota-router-settings] h2 { margin-block: 8px; }
[data-quota-router-settings] h3 { margin-block: 8px; }
[data-quota-router-settings] ol, [data-quota-router-settings] ul { margin: 8px 0 0; padding-inline-start: 1.4em; }
[data-quota-router-settings] ol li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 6px; }
[data-quota-router-settings] .quota-fields > label { min-width: 0; }
[data-quota-router-settings] .quota-editor-modal { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; overflow: auto; padding: 24px; background: rgba(15, 23, 42, .62); backdrop-filter: blur(5px); overscroll-behavior: contain; }
[data-quota-router-settings] .quota-editor-panel { container: quota-editor / inline-size; width: min(1120px, calc(100vw - 48px)); max-height: calc(100dvh - 48px); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; overflow: hidden; padding: 0; border: 1px solid color-mix(in srgb, var(--quota-border) 82%, #64748b); border-radius: 16px; color: var(--quota-text); background: var(--quota-surface); box-shadow: 0 24px 70px rgba(2, 6, 23, .34); scrollbar-gutter: stable; }
[data-quota-router-settings] .quota-editor-header { position: relative; z-index: 4; display: flex; justify-content: space-between; gap: 24px; align-items: flex-start; margin: 0; padding: clamp(20px, 2.6vw, 32px); border-bottom: 1px solid var(--quota-border); background: var(--quota-surface); box-shadow: 0 8px 16px rgba(15, 23, 42, .04); }
[data-quota-router-settings] .quota-editor-body { min-height: 0; overflow: auto; padding: 0 clamp(20px, 2.6vw, 32px); scrollbar-gutter: stable; }
[data-quota-router-settings] .quota-editor-body > :first-child { margin-top: 0; }
[data-quota-router-settings] .quota-editor-header h2 { margin: 5px 0 6px; letter-spacing: -.025em; }
[data-quota-router-settings] .quota-editor-header > div:first-child { min-width: 0; }
[data-quota-router-settings] .quota-editor-header .quota-button { flex: 0 0 auto; }
[data-quota-router-settings] .quota-editor-card { margin: 0 0 16px; background: var(--quota-surface-muted); box-shadow: none; }
[data-quota-router-settings] .quota-editor-card:last-of-type { margin-bottom: 20px; }
[data-quota-router-settings] .quota-editor-card > .quota-card-header { display: grid !important; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 24px; margin-bottom: 20px; }
[data-quota-router-settings] .quota-editor-card > .quota-card-header > :first-child { min-width: 0; }
[data-quota-router-settings] .quota-editor-card > .quota-card-header > :last-child:not(:first-child) { justify-self: end; max-width: 430px; min-width: 0; }
[data-quota-router-settings] .quota-editor-card > .quota-card-header > p:last-child { text-align: right; }
[data-quota-router-settings] .quota-global-fields { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; align-items: start !important; }
[data-quota-router-settings] .quota-source-fields { grid-template-columns: repeat(5, minmax(0, 1fr)) !important; align-items: start !important; }
[data-quota-router-settings] .quota-profile-fields { grid-template-columns: repeat(4, minmax(0, 1fr)) !important; align-items: start !important; }
[data-quota-router-settings] .quota-toggle { align-self: center; min-width: 0; }
[data-quota-router-settings] .quota-hero-stats { align-items: stretch; }
[data-quota-router-settings] .quota-stat { display: grid; align-content: center; gap: 3px; min-width: 74px; }
[data-quota-router-settings] .quota-stat strong { display: block; font-size: 18px; line-height: 1.15; }
[data-quota-router-settings] .quota-stat span { display: block; font-size: 12px; opacity: .7; }
[data-quota-router-settings] .quota-source-fields > .quota-toggle { align-self: center; }
[data-quota-router-settings] .quota-profile-fields > .quota-toggle { align-self: end; min-height: 42px; }
[data-quota-router-settings] .quota-mapping-row { grid-template-columns: minmax(150px, .8fr) minmax(0, 1.2fr) auto; align-items: center; }
[data-quota-router-settings] .quota-mapping-row > :first-child { display: grid; gap: 4px; align-content: center; min-width: 0; }
[data-quota-router-settings] .quota-mapping-row > :first-child strong { overflow-wrap: anywhere; }
[data-quota-router-settings] .quota-mapping-row > :first-child small { display: block; overflow-wrap: anywhere; }
[data-quota-router-settings] .quota-mapping-row > label { min-width: 0; }
[data-quota-router-settings] .quota-mapping-row > label > .quota-catalog-fields { min-width: 0; }
[data-quota-router-settings] .quota-mapping-row > .quota-badge { align-self: center; }

[data-quota-router-settings] .quota-button { border-color: var(--quota-border); background: var(--quota-surface); color: inherit; border-radius: 9px; padding: 8px 13px; font-weight: 700; line-height: 1.2; white-space: nowrap; transition: border-color 140ms ease, background 140ms ease, color 140ms ease, transform 140ms ease, box-shadow 140ms ease; }
[data-quota-router-settings] .quota-button:hover:not(:disabled) { border-color: color-mix(in srgb, var(--quota-accent) 52%, var(--quota-border)); background: color-mix(in srgb, var(--quota-accent) 6%, var(--quota-surface)); }
[data-quota-router-settings] .quota-button:active:not(:disabled) { transform: translateY(1px); }
[data-quota-router-settings] .quota-button--primary { border-color: var(--quota-accent); background: var(--quota-accent); color: #fff; box-shadow: 0 4px 10px rgba(37, 99, 235, .18); }
[data-quota-router-settings] .quota-button--primary:hover:not(:disabled) { border-color: var(--quota-accent-strong); background: var(--quota-accent-strong); }
[data-quota-router-settings] .quota-button--danger { border-color: light-dark(#fecaca, rgba(248, 113, 113, 0.35)); color: light-dark(#b91c1c, #fca5a5); background: light-dark(#fff7f7, rgba(239, 68, 68, 0.14)); }
[data-quota-router-settings] .quota-button--danger:hover:not(:disabled) { border-color: light-dark(#fca5a5, rgba(248, 113, 113, 0.55)); background: light-dark(#fee2e2, rgba(239, 68, 68, 0.24)); }
[data-quota-router-settings] .quota-budget-section { margin-top: 18px; padding-top: 16px; border-top: 1px dashed var(--quota-border); display: grid; gap: 10px; }
[data-quota-router-settings] .quota-budget-header { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
[data-quota-router-settings] .quota-budget-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(140px, .7fr) auto; gap: 10px; align-items: center; }
[data-quota-router-settings] .quota-save-bar { position: relative; z-index: 4; margin: 0; padding: 12px clamp(20px, 2.6vw, 32px) 20px; border: 1px solid var(--quota-border); border-radius: 12px; background: color-mix(in srgb, var(--quota-surface) 94%, transparent); box-shadow: 0 10px 24px rgba(15, 23, 42, .14); backdrop-filter: blur(10px); }
[data-quota-router-settings] .quota-summary-list { display: grid; gap: 0; }
[data-quota-router-settings] .quota-summary-row { display: grid; grid-template-columns: minmax(150px, .7fr) minmax(0, 2fr); gap: 16px; padding: 14px 0; border-top: 1px solid var(--quota-border); min-width: 0; }
[data-quota-router-settings] .quota-summary-row > :first-child { display: grid; gap: 4px; align-content: center; min-width: 0; }
[data-quota-router-settings] .quota-summary-row > :first-child strong, [data-quota-router-settings] .quota-summary-row > :first-child small { display: block; }
[data-quota-router-settings] .quota-summary-row > :first-child small { overflow-wrap: anywhere; }
[data-quota-router-settings] .quota-summary-route { display: inline-flex; gap: 7px; align-items: center; margin: 0 8px 6px 0; min-width: 0; }
[data-quota-router-settings] .quota-summary-route code { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@container quota-editor (max-width: 900px) {
  [data-quota-router-settings] .quota-global-fields { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
  [data-quota-router-settings] .quota-source-fields { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
  [data-quota-router-settings] .quota-profile-fields { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
  [data-quota-router-settings] .quota-editor-card > .quota-card-header { grid-template-columns: 1fr; gap: 8px; }
  [data-quota-router-settings] .quota-editor-card > .quota-card-header > :last-child { justify-self: stretch; max-width: none; }
  [data-quota-router-settings] .quota-editor-card > .quota-card-header > p:last-child { text-align: left; }
  [data-quota-router-settings] .quota-editor-card > .quota-card-header > .quota-button { justify-self: start; }
  [data-quota-router-settings] .quota-mapping-row { grid-template-columns: 1fr; align-items: stretch; }
  [data-quota-router-settings] .quota-catalog-fields { grid-template-columns: minmax(0, 1fr) minmax(130px, .5fr); }
}
@container quota-editor (max-width: 760px) {
  [data-quota-router-settings] .quota-fields, [data-quota-router-settings] .quota-global-fields, [data-quota-router-settings] .quota-source-fields, [data-quota-router-settings] .quota-profile-fields { grid-template-columns: 1fr !important; }
  [data-quota-router-settings] .quota-catalog-fields { grid-template-columns: 1fr !important; }
}
@container quota-page (max-width: 760px) {
  [data-quota-router-settings] .quota-summary-row { grid-template-columns: 1fr; }
  [data-quota-router-settings] .quota-hero { padding: 20px !important; }
}
@media (max-width: 760px) {
  [data-quota-router-settings] .quota-fields, [data-quota-router-settings] .quota-global-fields, [data-quota-router-settings] .quota-source-fields, [data-quota-router-settings] .quota-profile-fields { grid-template-columns: 1fr !important; }
  [data-quota-router-settings] .quota-editor-card > .quota-card-header { grid-template-columns: 1fr; gap: 8px; }
  [data-quota-router-settings] .quota-editor-card > .quota-card-header > :last-child { justify-self: stretch; max-width: none; }
  [data-quota-router-settings] .quota-editor-card > .quota-card-header > p:last-child { text-align: left; }
  [data-quota-router-settings] .quota-editor-card > .quota-card-header > .quota-button { justify-self: start; }

  [data-quota-router-settings] .quota-summary-row { grid-template-columns: 1fr; }
  [data-quota-router-settings] .quota-editor-modal { padding: 8px; align-items: start; }
  [data-quota-router-settings] .quota-editor-panel { width: 100%; max-height: calc(100dvh - 16px); border-radius: 13px; padding: 0; }
  [data-quota-router-settings] .quota-editor-header { align-items: stretch; flex-direction: column; gap: 16px; margin: 0; padding: 18px; }
  [data-quota-router-settings] .quota-editor-body { padding: 0 18px; }
  [data-quota-router-settings] .quota-editor-header > div:last-child { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  [data-quota-router-settings] .quota-editor-header > div:last-child .quota-button { min-width: 0; }
  [data-quota-router-settings] .quota-editor-header .quota-button { width: 100%; }
  [data-quota-router-settings] .quota-mapping-row { grid-template-columns: 1fr !important; align-items: stretch !important; }
  [data-quota-router-settings] .quota-budget-row { grid-template-columns: 1fr !important; }
  [data-quota-router-settings] .quota-catalog-fields { grid-template-columns: 1fr !important; }
  [data-quota-router-settings] .quota-save-bar { position: static !important; padding: 10px 12px 12px; }
  [data-quota-router-settings] .quota-save-bar > div:first-child { min-width: 0; }
  [data-quota-router-settings] .quota-hero { padding: 20px !important; }
}
@media (prefers-reduced-motion: reduce) {
  [data-quota-router-settings] *, [data-quota-router-settings] *::before, [data-quota-router-settings] *::after { transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
}
`;
function installQuotaRouterStyles() {
    if (typeof document === 'undefined')
        return () => { };
    let style = document.getElementById(STYLE_ID);
    if (style === null) {
        style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = CSS;
        document.head.append(style);
    }
    return () => style?.remove();
}
},
"./Settings": (module, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SOURCE_TIERS = void 0;
exports.normalizeConfig = normalizeConfig;
exports.trimConfig = trimConfig;
exports.eligibility = eligibility;
exports.configErrors = configErrors;
exports.projectedChains = projectedChains;
exports.changedUserConfig = changedUserConfig;
exports.QuotaRouterSettings = QuotaRouterSettings;
const jsx_runtime_1 = __quotaRequire("react/jsx-runtime");
const react_1 = __quotaRequire("react");
const catalog_1 = __quotaRequire("./catalog");
const SettingsStyles_1 = __quotaRequire("./SettingsStyles");
const SETTINGS_ROUTE = '/_dsh/quota-router/settings';
exports.SOURCE_TIERS = ['free', 'subscription', 'unlimited', 'quota', 'payg', 'paid', 'manual', 'emergency'];
const clone = (value) => JSON.parse(JSON.stringify(value));
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
function normalizeConfig(config) {
    const base = clone(config);
    delete base.persistence;
    const persistence = config.persistence === undefined ? undefined : clone(config.persistence);
    return {
        ...base,
        enabled: config.enabled !== false,
        matchCase: config.matchCase === true,
        transientFailureThreshold: config.transientFailureThreshold ?? 2,
        cooldownMs: config.cooldownMs ?? 60_000,
        stableCooldownMs: config.stableCooldownMs ?? 900_000,
        ledgerLimit: config.ledgerLimit ?? 200,
        allowPaidFallback: config.allowPaidFallback === true,
        sessionCacheAffinity: config.sessionCacheAffinity === true,
        notifyOnSwitch: config.notifyOnSwitch === true,
        dailyTokenBudget: clone(config.dailyTokenBudget ?? {}),
        budgetAction: config.budgetAction ?? 'block',
        budgetTimezone: config.budgetTimezone ?? 'UTC',
        ...(persistence === undefined ? {} : { persistence }),
        sources: clone(config.sources ?? []),
        profiles: clone(config.profiles ?? []),
    };
}
function trimConfig(draft) {
    const sources = draft.sources.map((source) => {
        const next = {
            id: source.id.trim(),
            provider: source.provider.trim(),
            tier: source.tier,
            priority: source.priority,
            ...(source.name?.trim() ? { name: source.name.trim() } : {}),
            ...(source.enabled === undefined ? {} : { enabled: source.enabled }),
            ...(source.autoEligible === undefined ? {} : { autoEligible: source.autoEligible }),
            ...(source.sessionPinHeader === undefined ? {} : { sessionPinHeader: source.sessionPinHeader.trim() === '' ? '' : source.sessionPinHeader.trim().toLowerCase() }),
        };
        if (source.schedule !== undefined) {
            const schedule = { ...source.schedule };
            if (schedule.preset === undefined && schedule.windows === undefined && schedule.holidays === undefined && schedule.workdays === undefined && schedule.peakPriority === undefined) {
                // omit empty schedule
            }
            else {
                next.schedule = schedule;
            }
        }
        return next;
    });
    const profiles = draft.profiles.map((profile) => {
        const next = {
            id: profile.id.trim(),
            keywords: profile.keywords.map((keyword) => keyword.trim()).filter(Boolean),
            modelBySource: profile.modelBySource,
            ...(profile.enabled === undefined ? {} : { enabled: profile.enabled }),
            ...(profile.reasoningEffort?.trim() ? { reasoningEffort: profile.reasoningEffort.trim() } : {}),
            ...(profile.sticky === undefined ? {} : { sticky: profile.sticky }),
        };
        const escalateTo = profile.escalateTo?.trim();
        if (escalateTo) {
            next.escalateTo = escalateTo;
            if (profile.escalateAfterFailures !== undefined)
                next.escalateAfterFailures = profile.escalateAfterFailures;
            if (profile.escalateKeywords !== undefined) {
                const keywords = profile.escalateKeywords.map((keyword) => keyword.trim()).filter(Boolean);
                if (keywords.length > 0)
                    next.escalateKeywords = keywords;
            }
        }
        return next;
    });
    const dailyTokenBudget = {};
    for (const [key, value] of Object.entries(draft.dailyTokenBudget)) {
        const trimmedKey = key.trim();
        dailyTokenBudget[trimmedKey === '' ? key : trimmedKey] = value;
    }
    const persistencePath = draft.persistence?.path?.trim();
    const next = {
        ...draft,
        budgetTimezone: draft.budgetTimezone.trim(),
        dailyTokenBudget,
        sources,
        profiles,
    };
    if (persistencePath)
        next.persistence = { path: persistencePath };
    else
        delete next.persistence;
    return next;
}
function eligibility(source, allowPaidFallback) {
    if (source.enabled === false)
        return { automatic: false, reason: '来源已禁用', tone: 'muted' };
    if (source.tier === 'manual' || source.tier === 'emergency')
        return { automatic: false, reason: `${source.tier} 始终手动`, tone: 'muted' };
    if (source.tier === 'paid' && !allowPaidFallback)
        return { automatic: false, reason: '付费保护未开启', tone: 'warning' };
    if (source.autoEligible === false)
        return { automatic: false, reason: '用户关闭自动选择', tone: 'muted' };
    return { automatic: true, reason: source.tier === 'paid' ? '已确认允许付费 fallback' : '自动候选', tone: source.tier === 'paid' ? 'warning' : 'safe' };
}
function routeFields(route) {
    return typeof route === 'string' ? { model: route, reasoningEffort: '' } : { model: route?.model ?? '', reasoningEffort: route?.reasoningEffort ?? '' };
}
function routeValue(model, reasoningEffort) { return reasoningEffort.trim() === '' ? model.trim() : { model: model.trim(), reasoningEffort: reasoningEffort.trim() }; }
function prioritySources(sources) { return sources.map((source, index) => ({ source, index })).sort((left, right) => left.source.priority - right.source.priority || left.index - right.index).map(({ source }) => source); }
function swap(items, from, to) { if (to < 0 || to >= items.length)
    return items; const next = [...items]; const [item] = next.splice(from, 1); if (item !== undefined)
    next.splice(to, 0, item); return next; }
function configErrors(draft) {
    const config = trimConfig(draft);
    const errors = [];
    const sourceIds = new Set();
    const priorities = new Set();
    for (const [index, source] of config.sources.entries()) {
        if (source.id === '')
            errors.push(`来源 ${index + 1} 缺少 ID`);
        if (sourceIds.has(source.id))
            errors.push(`来源 ID 重复：${source.id}`);
        sourceIds.add(source.id);
        if (source.provider === '')
            errors.push(`来源 ${source.id || index + 1} 缺少 DSH provider ID`);
        if (!Number.isSafeInteger(source.priority) || source.priority < 1)
            errors.push(`来源 ${source.id || index + 1} 的优先级必须是正整数`);
        if (source.sessionPinHeader !== undefined && source.sessionPinHeader !== '' && !/^[A-Za-z0-9-]+$/.test(source.sessionPinHeader)) {
            errors.push(`来源 ${source.id || index + 1} 的 Session Pin Header 只能包含字母、数字和连字符`);
        }
        if (priorities.has(source.priority))
            errors.push(`优先级 ${source.priority} 重复；请明确排序`);
        priorities.add(source.priority);
    }
    const profileIds = new Set();
    const profileById = new Map();
    for (const [index, profile] of config.profiles.entries()) {
        if (profile.id === '')
            errors.push(`任务 ${index + 1} 缺少 ID`);
        if (profileIds.has(profile.id))
            errors.push(`任务 ID 重复：${profile.id}`);
        profileIds.add(profile.id);
        if (profile.id !== '')
            profileById.set(profile.id, profile);
        if (profile.keywords.length === 0)
            errors.push(`任务 ${profile.id || index + 1} 至少需要一个关键词`);
        if (Object.keys(profile.modelBySource).length === 0)
            errors.push(`任务 ${profile.id || index + 1} 至少需要一个来源模型映射`);
        for (const [sourceId, route] of Object.entries(profile.modelBySource)) {
            if (!sourceIds.has(sourceId))
                errors.push(`任务 ${profile.id || index + 1} 引用了不存在的来源：${sourceId}`);
            if (routeFields(route).model.trim() === '')
                errors.push(`任务 ${profile.id || index + 1} 的 ${sourceId} 缺少模型 ID`);
        }
    }
    for (const [index, profile] of config.profiles.entries()) {
        if (profile.escalateTo !== undefined && profile.escalateTo !== '') {
            if (profile.escalateTo === profile.id) {
                errors.push(`任务 ${profile.id || index + 1} 的 escalateTo 不能指向自身`);
            }
            else if (!profileIds.has(profile.escalateTo)) {
                errors.push(`任务 ${profile.id || index + 1} 的 escalateTo 指向了不存在的任务：${profile.escalateTo}`);
            }
            else {
                const visited = new Set([profile.id]);
                let current = profileById.get(profile.escalateTo);
                while (current !== undefined) {
                    if (visited.has(current.id)) {
                        errors.push(`任务 ${profile.id || index + 1} 的 escalateTo 形成循环：${current.id}`);
                        break;
                    }
                    visited.add(current.id);
                    current = current.escalateTo === undefined ? undefined : profileById.get(current.escalateTo);
                }
            }
            if (profile.escalateAfterFailures !== undefined && (!Number.isSafeInteger(profile.escalateAfterFailures) || profile.escalateAfterFailures < 1)) {
                errors.push(`任务 ${profile.id || index + 1} 的失败升级阈值必须是正整数`);
            }
        }
    }
    for (const [key, value] of Object.entries(config.dailyTokenBudget)) {
        if (key.trim() === '')
            errors.push('日 Token 预算的来源或 Tier Key 不能为空');
        if (!Number.isSafeInteger(value) || value < 0)
            errors.push(`日 Token 预算 ${key || '(空)'} 必须是非负整数`);
    }
    if (config.budgetTimezone === '') {
        errors.push('预算时区不能为空');
    }
    else {
        try {
            new Intl.DateTimeFormat(undefined, { timeZone: config.budgetTimezone });
        }
        catch {
            errors.push(`预算时区无效：${config.budgetTimezone}`);
        }
    }
    if (!Number.isSafeInteger(config.transientFailureThreshold) || config.transientFailureThreshold < 1)
        errors.push('瞬态失败阈值必须是正整数');
    if (!Number.isFinite(config.cooldownMs) || config.cooldownMs < 1)
        errors.push('冷却时间必须大于 0');
    if (!Number.isFinite(config.stableCooldownMs) || config.stableCooldownMs < 0)
        errors.push('稳定失败冷却时间不能小于 0');
    if (!Number.isSafeInteger(config.ledgerLimit) || config.ledgerLimit < 1)
        errors.push('Ledger 条数必须是正整数');
    return errors;
}
function projectedChains(draft) {
    return draft.profiles.map((profile) => ({
        profile,
        candidates: prioritySources(draft.sources).flatMap((source) => {
            const route = profile.modelBySource[source.id];
            if (route === undefined)
                return [];
            const fields = routeFields(route);
            return [{ source, model: fields.model, reasoningEffort: fields.reasoningEffort || profile.reasoningEffort || '', status: eligibility(source, draft.allowPaidFallback) }];
        }),
    }));
}
function changedUserConfig(snapshot, draft) {
    const original = normalizeConfig(snapshot.value);
    const user = clone(snapshot.user ?? {});
    const userRecord = user;
    for (const key of [
        'enabled',
        'matchCase',
        'transientFailureThreshold',
        'cooldownMs',
        'stableCooldownMs',
        'ledgerLimit',
        'allowPaidFallback',
        'sessionCacheAffinity',
        'notifyOnSwitch',
        'dailyTokenBudget',
        'budgetAction',
        'budgetTimezone',
        'persistence',
        'sources',
        'profiles',
    ]) {
        if (!equal(draft[key], original[key])) {
            if (draft[key] === undefined)
                delete userRecord[key];
            else
                userRecord[key] = draft[key];
        }
    }
    delete userRecord.compaction;
    return user;
}
async function api(method, body) {
    const response = await fetch(SETTINGS_ROUTE, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const payload = await response.json();
    if (!response.ok || !payload.ok || payload.value === undefined)
        throw new Error(payload.error?.message ?? '请求失败');
    return payload.value;
}
function numeric(set) { return (event) => set(Number(event.target.value)); }
function CatalogProviderSelect({ value, catalog, disabled, onChange }) {
    const providers = catalog?.providers ?? [];
    return (0, jsx_runtime_1.jsxs)("select", { value: value, disabled: disabled || providers.length === 0, "aria-label": "DSH provider", onChange: (event) => onChange(event.target.value), children: [value === '' && (0, jsx_runtime_1.jsx)("option", { value: "", children: "\u9009\u62E9\u672C\u5730 DSH provider" }), value !== '' && !providers.some((provider) => provider.provider === value) && (0, jsx_runtime_1.jsxs)("option", { value: value, children: [value, "\uFF08\u672A\u5728\u672C\u5730\u76EE\u5F55\u4E2D\u5217\u51FA\uFF09"] }), providers.map((provider) => (0, jsx_runtime_1.jsxs)("option", { value: provider.provider, children: [provider.displayName, " \u00B7 ", provider.provider, provider.active ? '' : '（未激活）'] }, provider.provider))] });
}
function CatalogModelPicker({ provider, model, effort, catalog, disabled, onChange }) {
    const group = (0, catalog_1.groupFor)(catalog, provider);
    const selected = (0, catalog_1.modelFor)(catalog, provider, model);
    const listId = `quota-models-${(0, react_1.useId)().replaceAll(':', '')}`;
    return (0, jsx_runtime_1.jsxs)("div", { className: "quota-catalog-fields", style: styles.catalogFields, children: [(0, jsx_runtime_1.jsx)("input", { list: listId, "aria-label": `${provider} model`, placeholder: group === undefined ? '本地目录不可用；可输入模型 ID' : '选择或输入模型 ID', value: model, disabled: disabled, onChange: (event) => onChange(event.target.value, '') }), (0, jsx_runtime_1.jsx)("datalist", { id: listId, children: group?.models.map((candidate) => (0, jsx_runtime_1.jsx)("option", { value: candidate.id, children: candidate.name }, candidate.id)) }), (0, jsx_runtime_1.jsxs)("select", { "aria-label": `${provider} reasoning effort`, value: effort, disabled: disabled || model === '' || selected?.reasoning === undefined, onChange: (event) => onChange(model, event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "\u9ED8\u8BA4 effort" }), selected?.reasoning?.efforts.map((candidate) => (0, jsx_runtime_1.jsx)("option", { value: candidate.id, children: candidate.name }, candidate.id)), effort !== '' && !selected?.reasoning?.efforts.some((candidate) => candidate.id === effort) && (0, jsx_runtime_1.jsxs)("option", { value: effort, children: [effort, "\uFF08\u672A\u5217\u51FA\uFF09"] })] })] });
}
function Badge({ tone, children }) { return (0, jsx_runtime_1.jsx)("span", { className: "quota-badge", style: { ...styles.badge, ...(tone === 'safe' ? styles.safe : tone === 'warning' ? styles.warning : tone === 'danger' ? styles.danger : styles.mutedBadge) }, children: children }); }
function Button({ children, className, variant = 'default', ...props }) {
    const variantStyle = variant === 'primary' ? styles.primaryButton : variant === 'danger' ? styles.dangerButton : undefined;
    return (0, jsx_runtime_1.jsx)("button", { type: "button", ...props, className: `quota-button quota-button--${variant}${className === undefined ? '' : ` ${className}`}`, style: { ...styles.button, ...variantStyle, ...(props.disabled ? styles.disabled : {}) }, children: children });
}
function QuotaRouterSettings({ catalog: catalogSource }) {
    const catalogState = (0, react_1.useSyncExternalStore)(catalogSource.subscribe, catalogSource.getSnapshot, catalogSource.getSnapshot);
    const catalog = catalogState.catalog;
    const catalogError = catalogState.error;
    const [snapshot, setSnapshot] = (0, react_1.useState)();
    const [draft, setDraft] = (0, react_1.useState)();
    const [busy, setBusy] = (0, react_1.useState)(false);
    const [message, setMessage] = (0, react_1.useState)('');
    const [editing, setEditing] = (0, react_1.useState)(false);
    const [confirmDiscard, setConfirmDiscard] = (0, react_1.useState)(false);
    const [confirmDelete, setConfirmDelete] = (0, react_1.useState)();
    const editorPanelRef = (0, react_1.useRef)(null);
    const load = async (discard = false) => {
        if (!discard && draft !== undefined && snapshot !== undefined && !equal(draft, normalizeConfig(snapshot.value))) {
            setMessage('有未保存修改；再次点击“放弃并重新加载”确认。');
            return;
        }
        setBusy(true);
        try {
            const next = await api('GET');
            setSnapshot(next);
            setDraft(normalizeConfig(next.value));
            setMessage('');
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : '无法加载设置');
        }
        finally {
            setBusy(false);
        }
    };
    (0, react_1.useEffect)(() => { void load(true); }, []);
    (0, react_1.useEffect)(() => (0, SettingsStyles_1.installQuotaRouterStyles)(), []);
    const errors = (0, react_1.useMemo)(() => draft === undefined ? [] : configErrors(draft), [draft]);
    const chains = (0, react_1.useMemo)(() => draft === undefined ? [] : projectedChains(draft), [draft]);
    const dirty = draft !== undefined && snapshot !== undefined && !equal(draft, normalizeConfig(snapshot.value));
    const automaticCount = draft === undefined ? 0 : projectedChains(draft).flatMap((chain) => chain.candidates).filter((candidate) => candidate.status.automatic).length;
    const paidWarnings = draft === undefined ? [] : draft.sources.filter((source) => source.tier === 'paid' && source.autoEligible !== false);
    (0, react_1.useEffect)(() => {
        if (!editing)
            return;
        const frame = requestAnimationFrame(() => editorPanelRef.current?.focus());
        return () => cancelAnimationFrame(frame);
    }, [editing]);
    (0, react_1.useEffect)(() => {
        if (!editing)
            return;
        const onKeyDown = (event) => {
            if (event.key !== 'Escape')
                return;
            if (dirty)
                setConfirmDiscard(true);
            else
                setEditing(false);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [dirty, editing]);
    const update = (patch) => setDraft((current) => current === undefined ? current : { ...current, ...patch });
    const updateSource = (index, patch) => update({ sources: (draft?.sources ?? []).map((source, current) => current === index ? { ...source, ...patch } : source) });
    const updateProfile = (index, patch) => update({ profiles: (draft?.profiles ?? []).map((profile, current) => current === index ? { ...profile, ...patch } : profile) });
    const save = async () => {
        if (snapshot === undefined || draft === undefined || errors.length > 0)
            return;
        setBusy(true);
        try {
            const next = await api('POST', { action: 'save', expectedRevision: snapshot.revision, value: changedUserConfig(snapshot, trimConfig(draft)) });
            setSnapshot(next);
            setDraft(normalizeConfig(next.value));
            setMessage('已保存：路由器将实时重新校验候选。');
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : '保存失败');
        }
        finally {
            setBusy(false);
        }
    };
    if (snapshot === undefined || draft === undefined)
        return (0, jsx_runtime_1.jsx)("main", { "data-quota-router-settings": "true", className: "quota-page", style: styles.page, children: (0, jsx_runtime_1.jsxs)("section", { style: styles.card, children: [(0, jsx_runtime_1.jsx)("h1", { children: "Quota Router" }), (0, jsx_runtime_1.jsx)("p", { children: message || '正在加载设置…' }), (0, jsx_runtime_1.jsx)(Button, { onClick: () => void load(true), children: "\u91CD\u8BD5" })] }) });
    const readOnly = !snapshot.writable || busy;
    const removeSource = (source) => {
        const mapped = draft.profiles.filter((profile) => profile.modelBySource[source.id] !== undefined).length;
        if (mapped > 0) {
            setConfirmDelete(source);
            return;
        }
        update({ sources: draft.sources.filter((item) => item !== source) });
    };
    return (0, jsx_runtime_1.jsxs)("main", { "data-quota-router-settings": "true", className: "quota-page", style: styles.page, children: [(0, jsx_runtime_1.jsxs)("header", { className: "quota-hero", style: styles.hero, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("p", { style: styles.eyebrow, children: "DSH POLICY LAYER" }), (0, jsx_runtime_1.jsx)("h1", { style: styles.title, children: "Quota Router" }), (0, jsx_runtime_1.jsx)("p", { style: styles.subtitle, children: "\u628A\u201C\u5148\u7528\u54EA\u4E2A\u6765\u6E90\u201D\u4E0E\u201C\u8FD9\u4E2A\u4EFB\u52A1\u5230\u8BE5\u6765\u6E90\u7528\u54EA\u4E2A\u6A21\u578B\u201D\u5206\u5F00\u914D\u7F6E\uFF0C\u5F97\u5230\u53EF\u89E3\u91CA\u3001\u53EF\u63A7\u7684 fallback \u94FE\u3002" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "quota-hero-stats", style: styles.heroStats, children: [(0, jsx_runtime_1.jsxs)("div", { className: "quota-stat", children: [(0, jsx_runtime_1.jsx)("strong", { children: draft.enabled ? '已启用' : '已停用' }), (0, jsx_runtime_1.jsx)("span", { children: "\u8DEF\u7531\u7B56\u7565" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "quota-stat", children: [(0, jsx_runtime_1.jsx)("strong", { children: draft.sources.length }), (0, jsx_runtime_1.jsx)("span", { children: "\u6765\u6E90" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "quota-stat", children: [(0, jsx_runtime_1.jsx)("strong", { children: draft.profiles.filter((profile) => profile.enabled !== false).length }), (0, jsx_runtime_1.jsx)("span", { children: "\u542F\u7528\u4EFB\u52A1" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "quota-stat", children: [(0, jsx_runtime_1.jsx)("strong", { children: automaticCount }), (0, jsx_runtime_1.jsx)("span", { children: "\u81EA\u52A8\u5019\u9009" })] }), (0, jsx_runtime_1.jsx)(Button, { onClick: () => setEditing(true), disabled: busy, children: "\u7F16\u8F91\u7B56\u7565" })] })] }), (0, jsx_runtime_1.jsxs)("section", { style: styles.ownership, "aria-label": "Quota Router responsibilities", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)(Badge, { tone: "safe", children: "\u4F60\u53EF\u4EE5\u914D\u7F6E" }), (0, jsx_runtime_1.jsx)("h2", { style: styles.ownershipTitle, children: "\u8DEF\u7531\u7B56\u7565" }), (0, jsx_runtime_1.jsx)("p", { children: "\u9009\u62E9\u54EA\u4E9B\u6765\u6E90\u4F18\u5148\u3001\u54EA\u4E9B\u5173\u952E\u8BCD\u5C5E\u4E8E\u54EA\u4E2A\u4EFB\u52A1\u3001\u6BCF\u4E2A\u6765\u6E90\u4F7F\u7528\u54EA\u4E2A\u6A21\u578B\uFF0C\u4EE5\u53CA\u4ED8\u8D39\u4FDD\u62A4\u3001\u91CD\u8BD5\u9608\u503C\u3001\u51B7\u5374\u65F6\u95F4\u548C\u8BB0\u5F55\u4FDD\u7559\u91CF\u3002" })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)(Badge, { tone: "muted", children: "\u63D2\u4EF6\u8D1F\u8D23" }), (0, jsx_runtime_1.jsx)("h2", { style: styles.ownershipTitle, children: "\u9009\u62E9\u4E0E\u5207\u6362" }), (0, jsx_runtime_1.jsx)("p", { children: "\u5148\u5339\u914D\u7B2C\u4E00\u4E2A\u7B26\u5408\u6761\u4EF6\u7684\u4EFB\u52A1\uFF1B\u53EA\u4F7F\u7528 DSH \u5DF2\u6CE8\u518C\u5E76\u9A8C\u8BC1\u901A\u8FC7\u7684\u6A21\u578B\u3002\u914D\u989D\u6216\u6743\u9650\u5931\u8D25\u4F1A\u5207\u5230\u4E0B\u4E00\u5019\u9009\uFF0C\u6682\u6001\u9519\u8BEF\u4F1A\u5148\u4EA4\u7ED9 DSH \u91CD\u8BD5\uFF0C\u8FBE\u5230\u9608\u503C\u540E\u624D\u51B7\u5374\u5E76\u5207\u6362\u3002" })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)(Badge, { tone: "warning", children: "DSH \u8D1F\u8D23" }), (0, jsx_runtime_1.jsx)("h2", { style: styles.ownershipTitle, children: "\u57FA\u7840\u8BBE\u65BD" }), (0, jsx_runtime_1.jsxs)("p", { children: ["provider\u3001\u51ED\u636E\u3001\u6A21\u578B\u76EE\u5F55\u3001\u6A21\u578B\u80FD\u529B\u3001\u5B9E\u9645\u8BF7\u6C42\u548C adapter \u91CD\u8BD5\u7531 DSH \u7BA1\u7406\u3002\u8BF7\u5230 ", (0, jsx_runtime_1.jsx)("strong", { children: "DSH Models" }), " \u548C ", (0, jsx_runtime_1.jsx)("strong", { children: "compaction-basic" }), " \u8BBE\u7F6E\u3002"] })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)(Badge, { tone: "warning", children: "\u8BF7\u6CE8\u610F" }), (0, jsx_runtime_1.jsx)("h2", { style: styles.ownershipTitle, children: "\u5B83\u4E0D\u4FDD\u8BC1\u4EC0\u4E48" }), (0, jsx_runtime_1.jsx)("p", { children: "\u5B83\u4E0D\u8BAD\u7EC3\u6216\u6539\u5584\u6A21\u578B\uFF0C\u4E5F\u4E0D\u4FDD\u8BC1 fallback \u4E00\u5B9A\u6210\u529F\u3002\u6240\u6709\u5019\u9009\u90FD\u4E0D\u53EF\u7528\u65F6\u4FDD\u7559 DSH \u539F\u59CB\u9519\u8BEF\uFF1BRoute Receipt \u548C ledger \u76EE\u524D\u53EA\u4FDD\u7559\u6709\u9650\u7684\u8FDB\u7A0B\u5185\u8BB0\u5F55\uFF0C\u4E0D\u662F\u6C38\u4E45\u8D26\u5355\u3002" })] })] }), (0, jsx_runtime_1.jsxs)("section", { style: styles.card, children: [(0, jsx_runtime_1.jsxs)("header", { style: styles.cardHeader, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("p", { style: styles.eyebrow, children: "CURRENT CONFIGURATION" }), (0, jsx_runtime_1.jsx)("h2", { children: "\u5F53\u524D\u8DEF\u7531\u7ED3\u679C" }), (0, jsx_runtime_1.jsx)("p", { style: styles.small, children: "\u8FD9\u91CC\u53EA\u5C55\u793A\u914D\u7F6E\u6295\u5F71\uFF1B\u70B9\u51FB\u201C\u7F16\u8F91\u7B56\u7565\u201D\u540E\u5728\u5BBD\u5F39\u5C42\u4E2D\u4FEE\u6539\u3002" })] }), (0, jsx_runtime_1.jsx)(Button, { onClick: () => void load(true), disabled: busy, children: "\u5237\u65B0" })] }), (0, jsx_runtime_1.jsx)("div", { className: "quota-summary-list", style: styles.summaryList, children: chains.map(({ profile, candidates }, profileIndex) => (0, jsx_runtime_1.jsxs)("article", { className: "quota-summary-row", style: styles.summaryRow, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("strong", { children: profile.id || '未命名任务' }), (0, jsx_runtime_1.jsxs)("small", { children: [profile.keywords.slice(0, 4).join(' · ') || '无关键词', profile.keywords.length > 4 ? ' …' : ''] }), profile.escalateTo !== undefined && profile.escalateTo.trim() !== '' && (0, jsx_runtime_1.jsx)(Badge, { tone: "warning", children: `→ ${profile.escalateTo}` })] }), (0, jsx_runtime_1.jsx)("div", { style: styles.summaryChain, children: candidates.length === 0 ? (0, jsx_runtime_1.jsx)("span", { style: styles.small, children: "\u6CA1\u6709\u6765\u6E90\u6620\u5C04" }) : candidates.map((candidate, candidateIndex) => (0, jsx_runtime_1.jsxs)("span", { style: styles.summaryRoute, children: [(0, jsx_runtime_1.jsxs)("code", { children: [candidate.source.provider, "/", candidate.model] }), (0, jsx_runtime_1.jsx)(Badge, { tone: candidate.status.tone, children: candidate.status.automatic ? '自动' : '跳过' })] }, `${candidate.source.id}-${candidateIndex}`)) })] }, `${profile.id}-${profileIndex}`)) })] }), editing && (0, jsx_runtime_1.jsx)("div", { className: "quota-editor-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "quota-editor-title", children: (0, jsx_runtime_1.jsxs)("div", { ref: editorPanelRef, className: "quota-editor-panel", tabIndex: -1, children: [(0, jsx_runtime_1.jsxs)("header", { className: "quota-editor-header", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("p", { style: styles.eyebrow, children: "POLICY EDITOR" }), (0, jsx_runtime_1.jsx)("h2", { id: "quota-editor-title", children: "\u7F16\u8F91 Quota Router \u7B56\u7565" }), (0, jsx_runtime_1.jsxs)("p", { style: styles.small, children: [dirty ? '有未保存修改' : '当前配置已保存', " \u00B7 \u672C\u5730\u6A21\u578B\u76EE\u5F55\u7528\u4E8E\u8F85\u52A9\u9009\u62E9\uFF0CDSH native validation \u662F\u6700\u7EC8\u6821\u9A8C\u3002"] })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles.actions, children: [(0, jsx_runtime_1.jsx)(Button, { onClick: () => { if (dirty)
                                                setConfirmDiscard(true);
                                            else
                                                setEditing(false); }, children: "\u53D6\u6D88" }), (0, jsx_runtime_1.jsx)(Button, { variant: "primary", disabled: busy || !snapshot.writable || errors.length > 0 || !dirty, onClick: () => void save().then(() => setEditing(false)), children: "\u4FDD\u5B58" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "quota-editor-body", children: [message !== '' && (0, jsx_runtime_1.jsx)("p", { style: styles.notice, children: message }), catalogError !== undefined && (0, jsx_runtime_1.jsxs)("p", { style: styles.paidAlert, children: [(0, jsx_runtime_1.jsx)(Badge, { tone: "warning", children: "\u672C\u5730\u76EE\u5F55\u6682\u4E0D\u53EF\u7528" }), " ", catalogError, "\u3002\u5DF2\u4FDD\u5B58\u7684 provider/model \u4FDD\u6301\u4E0D\u53D8\uFF1B\u53EF\u7EE7\u7EED\u4F7F\u7528\u81EA\u5B9A\u4E49 model ID\uFF0C\u8FD0\u884C\u65F6\u4ECD\u7531 DSH native validation \u6700\u7EC8\u6821\u9A8C\u3002"] }), !snapshot.writable && (0, jsx_runtime_1.jsx)("p", { style: styles.error, children: "\u5F53\u524D Settings provider \u662F\u53EA\u8BFB\u72B6\u6001\uFF1B\u9875\u9762\u4EC5\u4F9B\u67E5\u770B\u3002" }), paidWarnings.length > 0 && (0, jsx_runtime_1.jsxs)("section", { style: styles.paidAlert, children: [(0, jsx_runtime_1.jsx)(Badge, { tone: "warning", children: "\u4ED8\u8D39\u98CE\u9669" }), (0, jsx_runtime_1.jsxs)("strong", { children: [paidWarnings.map((source) => source.id).join('、'), " \u6807\u8BB0\u4E3A paid\u3002"] }), (0, jsx_runtime_1.jsx)("p", { children: "\u53EA\u6709\u5F00\u542F\u201C\u5141\u8BB8\u81EA\u52A8\u4ED8\u8D39 fallback\u201D\u540E\uFF0C\u5B83\u4EEC\u624D\u4F1A\u81EA\u52A8\u8DEF\u7531\uFF1B\u9ED8\u8BA4\u5173\u95ED\u4EE5\u907F\u514D\u610F\u5916\u6D88\u8017\u3002" })] }), errors.length > 0 && (0, jsx_runtime_1.jsxs)("section", { style: styles.error, children: [(0, jsx_runtime_1.jsx)("strong", { children: "\u4FDD\u5B58\u524D\u8BF7\u4FEE\u590D\uFF1A" }), (0, jsx_runtime_1.jsx)("ul", { children: errors.map((error) => (0, jsx_runtime_1.jsx)("li", { children: error }, error)) })] }), (0, jsx_runtime_1.jsxs)("section", { className: "quota-editor-card", style: styles.editorCard, children: [(0, jsx_runtime_1.jsxs)("header", { className: "quota-card-header", style: styles.cardHeader, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("p", { style: styles.eyebrow, children: "USER POLICY" }), (0, jsx_runtime_1.jsx)("h2", { children: "\u5168\u5C40\u884C\u4E3A" })] }), (0, jsx_runtime_1.jsx)("p", { style: styles.small, children: "\u8FD9\u4E9B\u662F\u7528\u6237\u7B56\u7565\uFF1B\u7A33\u5B9A/\u77AC\u6001\u9519\u8BEF\u5206\u7C7B\u548C fallback \u7B97\u6CD5\u672C\u8EAB\u7531\u63D2\u4EF6\u56FA\u5B9A\u5B9E\u73B0\u3002" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "quota-fields quota-global-fields", style: styles.fields, children: [(0, jsx_runtime_1.jsxs)("label", { className: "quota-toggle", style: styles.toggle, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: draft.enabled, disabled: readOnly, onChange: (event) => update({ enabled: event.target.checked }) }), (0, jsx_runtime_1.jsx)("span", { children: "\u542F\u7528 Quota Router" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "quota-toggle", style: styles.toggle, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: draft.matchCase, disabled: readOnly, onChange: (event) => update({ matchCase: event.target.checked }) }), (0, jsx_runtime_1.jsx)("span", { children: "\u5173\u952E\u8BCD\u533A\u5206\u5927\u5C0F\u5199" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "quota-toggle", style: styles.toggle, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: draft.allowPaidFallback, disabled: readOnly, onChange: (event) => update({ allowPaidFallback: event.target.checked }) }), (0, jsx_runtime_1.jsx)("span", { children: "\u5141\u8BB8\u81EA\u52A8\u4ED8\u8D39 fallback" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "quota-toggle", style: styles.toggle, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: draft.sessionCacheAffinity, disabled: readOnly, onChange: (event) => update({ sessionCacheAffinity: event.target.checked }) }), (0, jsx_runtime_1.jsx)("span", { children: "\u4F1A\u8BDD Prompt Cache \u4EB2\u548C" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "quota-toggle", style: styles.toggle, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: draft.notifyOnSwitch, disabled: readOnly, onChange: (event) => update({ notifyOnSwitch: event.target.checked }) }), (0, jsx_runtime_1.jsx)("span", { children: "\u5207\u6362/\u5347\u7EA7\u65F6\u8F93\u51FA\u63D0\u793A" })] }), (0, jsx_runtime_1.jsx)(Field, { label: "\u9884\u7B97\u8D85\u9650\u52A8\u4F5C", hint: "\u8D85\u51FA\u65E5 Token \u9884\u7B97\u65F6\u7684\u884C\u4E3A", children: (0, jsx_runtime_1.jsxs)("select", { value: draft.budgetAction, disabled: readOnly, onChange: (event) => update({ budgetAction: event.target.value }), children: [(0, jsx_runtime_1.jsx)("option", { value: "block", children: "block\uFF08\u62E6\u622A\u5E76\u56DE\u9000\uFF09" }), (0, jsx_runtime_1.jsx)("option", { value: "warn", children: "warn\uFF08\u4EC5\u544A\u8B66\uFF09" })] }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u77AC\u6001\u5931\u8D25\u9608\u503C", hint: "\u540C\u4E00 source route \u7D2F\u79EF\u5230\u6B64\u6B21\u6570\u624D\u51B7\u5374", children: (0, jsx_runtime_1.jsx)("input", { type: "number", min: "1", value: draft.transientFailureThreshold, disabled: readOnly, onChange: numeric((value) => update({ transientFailureThreshold: value })) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u51B7\u5374\u65F6\u95F4", hint: "\u6BEB\u79D2", children: (0, jsx_runtime_1.jsx)("input", { type: "number", min: "1", value: draft.cooldownMs, disabled: readOnly, onChange: numeric((value) => update({ cooldownMs: value })) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u7A33\u5B9A\u5931\u8D25\u51B7\u5374\u65F6\u95F4", hint: "\u6BEB\u79D2\uFF0C0 \u8868\u793A\u7981\u7528\u8DE8\u8F6E\u51B7\u5374", children: (0, jsx_runtime_1.jsx)("input", { type: "number", min: "0", value: draft.stableCooldownMs, disabled: readOnly, onChange: numeric((value) => update({ stableCooldownMs: value })) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "Ledger \u4FDD\u7559", hint: "\u6700\u8FD1\u8DEF\u7531\u51B3\u7B56\u6761\u6570", children: (0, jsx_runtime_1.jsx)("input", { type: "number", min: "1", value: draft.ledgerLimit, disabled: readOnly, onChange: numeric((value) => update({ ledgerLimit: value })) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u9884\u7B97\u65F6\u533A", hint: "IANA \u65F6\u533A\u540D", children: (0, jsx_runtime_1.jsx)("input", { value: draft.budgetTimezone, placeholder: "UTC / Asia/Shanghai", disabled: readOnly, onChange: (event) => update({ budgetTimezone: event.target.value }) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u9884\u7B97\u6301\u4E45\u5316\u8DEF\u5F84", hint: "\u53EF\u9009 JSONL \u6587\u4EF6\u8DEF\u5F84", children: (0, jsx_runtime_1.jsx)("input", { value: draft.persistence?.path ?? '', placeholder: "\u53EF\u9009 JSONL \u6587\u4EF6\u8DEF\u5F84", disabled: readOnly, onChange: (event) => { const nextPath = event.target.value; if (nextPath.trim() === '') {
                                                            const next = { ...draft };
                                                            delete next.persistence;
                                                            setDraft(next);
                                                        }
                                                        else
                                                            update({ persistence: { path: nextPath } }); } }) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "quota-budget-section", children: [(0, jsx_runtime_1.jsxs)("div", { className: "quota-budget-header", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("strong", { children: "\u65E5 Token \u9884\u7B97 (dailyTokenBudget)" }), (0, jsx_runtime_1.jsx)("p", { style: styles.small, children: "\u6309 sourceId \u6216 tier \u9650\u5236\u6BCF\u65E5 input + output Token \u4E0A\u9650\uFF080 \u8868\u793A\u7981\u6B62\u81EA\u52A8\u9009\u62E9\uFF09\u3002" })] }), (0, jsx_runtime_1.jsx)(Button, { disabled: readOnly || draft.dailyTokenBudget[''] !== undefined, onClick: () => update({ dailyTokenBudget: { ...draft.dailyTokenBudget, '': 100_000 } }), children: "\u6DFB\u52A0\u9884\u7B97" })] }), Object.entries(draft.dailyTokenBudget).length === 0 ? (0, jsx_runtime_1.jsx)("p", { style: styles.small, children: "\u672A\u914D\u7F6E\u65E5 Token \u9884\u7B97\u3002" }) : Object.entries(draft.dailyTokenBudget).map(([budgetKey, budgetLimit], rowIndex) => (0, jsx_runtime_1.jsxs)("div", { className: "quota-budget-row", children: [(0, jsx_runtime_1.jsx)("input", { "aria-label": `预算 Key ${rowIndex + 1}`, placeholder: "sourceId \u6216 tier\uFF08\u5982 free\uFF09", value: budgetKey, disabled: readOnly, onChange: (event) => { const entries = Object.entries(draft.dailyTokenBudget).map(([k, v], i) => i === rowIndex ? [event.target.value, v] : [k, v]); update({ dailyTokenBudget: Object.fromEntries(entries) }); } }), (0, jsx_runtime_1.jsx)("input", { "aria-label": `预算上限 ${rowIndex + 1}`, type: "number", min: "0", value: budgetLimit, disabled: readOnly, onChange: (event) => { const entries = Object.entries(draft.dailyTokenBudget).map(([k, v], i) => i === rowIndex ? [k, Number(event.target.value)] : [k, v]); update({ dailyTokenBudget: Object.fromEntries(entries) }); } }), (0, jsx_runtime_1.jsx)(Button, { variant: "danger", disabled: readOnly, onClick: () => { const entries = Object.entries(draft.dailyTokenBudget).filter((_, i) => i !== rowIndex); update({ dailyTokenBudget: Object.fromEntries(entries) }); }, children: "\u5220\u9664" })] }, rowIndex))] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "quota-editor-card", style: styles.editorCard, children: [(0, jsx_runtime_1.jsxs)("header", { className: "quota-card-header", style: styles.cardHeader, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("p", { style: styles.eyebrow, children: "GLOBAL SOURCE ORDER" }), (0, jsx_runtime_1.jsx)("h2", { children: "\u6765\u6E90\u4F18\u5148\u7EA7" }), (0, jsx_runtime_1.jsx)("p", { style: styles.small, children: "\u6570\u5B57\u8D8A\u5C0F\u8D8A\u4F18\u5148\u3002tier \u53EA\u662F\u4F60\u7684\u6210\u672C/\u7528\u9014\u6807\u7B7E\uFF0C\u7EDD\u4E0D\u6539\u53D8\u6392\u5E8F\uFF0C\u4E5F\u4E0D\u4FDD\u8BC1\u771F\u5B9E\u4EF7\u683C\u6216\u4F59\u989D\u3002" })] }), (0, jsx_runtime_1.jsx)(Button, { disabled: readOnly, onClick: () => { const priority = Math.max(0, ...draft.sources.map((source) => source.priority)) + 1; update({ sources: [...draft.sources, { id: '', provider: '', tier: 'subscription', priority, autoEligible: true }] }); }, children: "\u6DFB\u52A0\u6765\u6E90" })] }), (0, jsx_runtime_1.jsx)("div", { className: "quota-source-list", style: styles.list, children: prioritySources(draft.sources).map((source) => { const rawIndex = draft.sources.indexOf(source); const status = eligibility(source, draft.allowPaidFallback); const mapped = draft.profiles.filter((profile) => profile.modelBySource[source.id] !== undefined).length; const schedulePreset = source.schedule?.preset; const scheduleAction = source.schedule?.action ?? 'deprioritize'; return (0, jsx_runtime_1.jsxs)("article", { style: styles.sourceCard, children: [(0, jsx_runtime_1.jsxs)("header", { style: styles.itemHeader, children: [(0, jsx_runtime_1.jsxs)("div", { style: styles.actions, children: [(0, jsx_runtime_1.jsx)(Badge, { tone: status.tone, children: status.reason }), schedulePreset !== undefined && (0, jsx_runtime_1.jsx)(Badge, { tone: scheduleAction === 'block' ? 'danger' : 'warning', children: scheduleAction === 'block' ? '峰谷拦截' : '峰谷降权' }), (0, jsx_runtime_1.jsxs)("strong", { style: styles.rank, children: ["#", source.priority] }), (0, jsx_runtime_1.jsx)("span", { children: source.id || '新来源' })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles.actions, children: [(0, jsx_runtime_1.jsx)(Button, { disabled: readOnly || rawIndex === 0, onClick: () => update({ sources: swap(draft.sources, rawIndex, rawIndex - 1).map((item, index) => ({ ...item, priority: index + 1 })) }), children: "\u2191" }), (0, jsx_runtime_1.jsx)(Button, { disabled: readOnly || rawIndex === draft.sources.length - 1, onClick: () => update({ sources: swap(draft.sources, rawIndex, rawIndex + 1).map((item, index) => ({ ...item, priority: index + 1 })) }), children: "\u2193" }), (0, jsx_runtime_1.jsx)(Button, { disabled: readOnly, onClick: () => removeSource(source), children: "\u5220\u9664" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "quota-fields quota-source-fields", style: styles.fields, children: [(0, jsx_runtime_1.jsx)(Field, { label: "\u6765\u6E90 ID", hint: "\u4FDD\u5B58\u540E\u4E3A\u7A33\u5B9A\u6620\u5C04 key", children: (0, jsx_runtime_1.jsx)("input", { value: source.id, disabled: readOnly || source.id.trim() !== '', onChange: (event) => updateSource(rawIndex, { id: event.target.value }) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "DSH Provider", hint: "\u8BFB\u53D6\u672C\u5730 DSH Models \u76EE\u5F55", children: (0, jsx_runtime_1.jsx)(CatalogProviderSelect, { value: source.provider, catalog: catalog, disabled: readOnly, onChange: (provider) => updateSource(rawIndex, { provider }) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u663E\u793A\u540D\u79F0", children: (0, jsx_runtime_1.jsx)("input", { value: source.name ?? '', disabled: readOnly, onChange: (event) => updateSource(rawIndex, { name: event.target.value }) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "Tier", children: (0, jsx_runtime_1.jsx)("select", { value: source.tier, disabled: readOnly, onChange: (event) => updateSource(rawIndex, { tier: event.target.value }), children: exports.SOURCE_TIERS.map((tier) => (0, jsx_runtime_1.jsx)("option", { children: tier }, tier)) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "Priority", children: (0, jsx_runtime_1.jsx)("input", { type: "number", min: "1", value: source.priority, disabled: readOnly, onChange: numeric((value) => updateSource(rawIndex, { priority: value })) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "Session Pin Header", hint: "\u7C98\u6027\u8DEF\u7531\u8F6C\u53D1\u7684 Header\uFF08\u7559\u7A7A\u53EF\u7981\u7528\u9ED8\u8BA4\uFF09", children: (0, jsx_runtime_1.jsx)("input", { value: source.sessionPinHeader ?? '', placeholder: source.provider === 'free-best-router' ? 'x-free-router-session（默认）' : '可选', disabled: readOnly, onChange: (event) => updateSource(rawIndex, { sessionPinHeader: event.target.value }) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u5CF0\u8C37\u8C03\u5EA6", children: (0, jsx_runtime_1.jsxs)("select", { value: schedulePreset ?? '', disabled: readOnly, onChange: (event) => { const preset = event.target.value; if (preset === '') {
                                                                        const nextSchedule = source.schedule === undefined ? undefined : { ...source.schedule };
                                                                        if (nextSchedule !== undefined) {
                                                                            delete nextSchedule.preset;
                                                                            delete nextSchedule.action;
                                                                        }
                                                                        const nextSource = { ...source };
                                                                        if (nextSchedule === undefined || (nextSchedule.windows === undefined && nextSchedule.holidays === undefined && nextSchedule.workdays === undefined && nextSchedule.peakPriority === undefined))
                                                                            delete nextSource.schedule;
                                                                        else
                                                                            nextSource.schedule = nextSchedule;
                                                                        update({ sources: draft.sources.map((item, current) => current === rawIndex ? nextSource : item) });
                                                                    }
                                                                    else {
                                                                        updateSource(rawIndex, { schedule: { ...source.schedule, preset, action: source.schedule?.action ?? 'deprioritize' } });
                                                                    } }, children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "\u65E0" }), (0, jsx_runtime_1.jsx)("option", { value: "cn-deepseek-peak", children: "cn-deepseek-peak (\u5DE5\u4F5C\u65E5 09-12 & 14-18)" })] }) }), schedulePreset !== undefined && (0, jsx_runtime_1.jsx)(Field, { label: "\u9AD8\u5CF0\u52A8\u4F5C", children: (0, jsx_runtime_1.jsxs)("select", { value: scheduleAction, disabled: readOnly, onChange: (event) => updateSource(rawIndex, { schedule: { ...source.schedule, action: event.target.value } }), children: [(0, jsx_runtime_1.jsx)("option", { value: "deprioritize", children: "deprioritize\uFF08\u964D\u6743\uFF09" }), (0, jsx_runtime_1.jsx)("option", { value: "block", children: "block\uFF08\u62E6\u622A\uFF09" })] }) }), (0, jsx_runtime_1.jsxs)("label", { className: "quota-toggle", style: styles.toggle, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: source.enabled !== false, disabled: readOnly, onChange: (event) => updateSource(rawIndex, { enabled: event.target.checked }) }), (0, jsx_runtime_1.jsx)("span", { children: "\u542F\u7528\u6765\u6E90" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "quota-toggle", style: styles.toggle, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: source.autoEligible !== false, disabled: readOnly || source.tier === 'manual' || source.tier === 'emergency', onChange: (event) => updateSource(rawIndex, { autoEligible: event.target.checked }) }), (0, jsx_runtime_1.jsx)("span", { children: "\u5141\u8BB8\u81EA\u52A8\u5019\u9009" })] })] }), (0, jsx_runtime_1.jsxs)("p", { style: styles.small, children: ["\u6620\u5C04\u5230 ", mapped, " \u4E2A profile \u00B7 \u8FD0\u884C\u65F6\u4F1A\u8FDB\u884C DSH native provider/model validation\u3002"] })] }, `${source.id}-${rawIndex}`); }) })] }), (0, jsx_runtime_1.jsxs)("section", { className: "quota-editor-card", style: styles.editorCard, children: [(0, jsx_runtime_1.jsxs)("header", { className: "quota-card-header", style: styles.cardHeader, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("p", { style: styles.eyebrow, children: "TASK MODEL DECOMPOSITION" }), (0, jsx_runtime_1.jsx)("h2", { children: "\u4EFB\u52A1 Profile" }), (0, jsx_runtime_1.jsx)("p", { style: styles.small, children: "profile \u987A\u5E8F\u5C31\u662F first-match \u987A\u5E8F\u3002\u628A\u66F4\u5177\u4F53\u7684\u5173\u952E\u8BCD\u653E\u5728\u66F4\u901A\u7528\u7684 profile \u524D\u9762\u3002" })] }), (0, jsx_runtime_1.jsx)(Button, { disabled: readOnly, onClick: () => update({ profiles: [...draft.profiles, { id: '', keywords: [], modelBySource: {} }] }), children: "\u6DFB\u52A0\u4EFB\u52A1" })] }), draft.profiles.map((profile, index) => (0, jsx_runtime_1.jsxs)("article", { style: styles.profileCard, children: [(0, jsx_runtime_1.jsxs)("header", { style: styles.itemHeader, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsxs)("strong", { children: ["#", index + 1, " ", profile.id || '新任务'] }), profile.enabled === false && (0, jsx_runtime_1.jsx)(Badge, { tone: "muted", children: "\u5DF2\u7981\u7528\uFF0C\u4E0D\u53C2\u4E0E\u5339\u914D" })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles.actions, children: [(0, jsx_runtime_1.jsx)(Button, { disabled: readOnly || index === 0, onClick: () => update({ profiles: swap(draft.profiles, index, index - 1) }), children: "\u2191" }), (0, jsx_runtime_1.jsx)(Button, { disabled: readOnly || index === draft.profiles.length - 1, onClick: () => update({ profiles: swap(draft.profiles, index, index + 1) }), children: "\u2193" }), (0, jsx_runtime_1.jsx)(Button, { disabled: readOnly, onClick: () => update({ profiles: draft.profiles.filter((_, current) => current !== index) }), children: "\u5220\u9664" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "quota-fields quota-profile-fields", style: styles.fields, children: [(0, jsx_runtime_1.jsx)(Field, { label: "Profile ID", children: (0, jsx_runtime_1.jsx)("input", { value: profile.id, disabled: readOnly, onChange: (event) => updateProfile(index, { id: event.target.value }) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u5173\u952E\u8BCD", hint: "\u9017\u53F7\u5206\u9694\uFF0C\u4EFB\u610F\u547D\u4E2D", children: (0, jsx_runtime_1.jsx)("input", { value: profile.keywords.join(', '), disabled: readOnly, onChange: (event) => updateProfile(index, { keywords: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) }) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u9ED8\u8BA4 Reasoning Effort", children: (0, jsx_runtime_1.jsx)("input", { value: profile.reasoningEffort ?? '', placeholder: "\u53EF\u9009\uFF1B\u7531 DSH \u6821\u9A8C", disabled: readOnly, onChange: (event) => { const profiles = draft.profiles.map((current, currentIndex) => { if (currentIndex !== index)
                                                                    return current; const next = { ...current }; if (event.target.value.trim() === '')
                                                                    delete next.reasoningEffort;
                                                                else
                                                                    next.reasoningEffort = event.target.value; return next; }); update({ profiles }); } }) }), (0, jsx_runtime_1.jsx)(Field, { label: "Cache \u7C98\u6027", children: (0, jsx_runtime_1.jsxs)("select", { value: profile.sticky === undefined ? '' : profile.sticky ? 'true' : 'false', disabled: readOnly, onChange: (event) => { const profiles = draft.profiles.map((current, currentIndex) => { if (currentIndex !== index)
                                                                    return current; const next = { ...current }; if (event.target.value === '')
                                                                    delete next.sticky;
                                                                else
                                                                    next.sticky = event.target.value === 'true'; return next; }); update({ profiles }); }, children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "\u7EE7\u627F\u5168\u5C40" }), (0, jsx_runtime_1.jsx)("option", { value: "true", children: "\u5F3A\u5236\u5F00\u542F" }), (0, jsx_runtime_1.jsx)("option", { value: "false", children: "\u5F3A\u5236\u5173\u95ED" })] }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u7EB5\u5411\u5347\u7EA7\u76EE\u6807", children: (0, jsx_runtime_1.jsxs)("select", { value: profile.escalateTo ?? '', disabled: readOnly, onChange: (event) => { const target = event.target.value; const profiles = draft.profiles.map((current, currentIndex) => { if (currentIndex !== index)
                                                                    return current; const next = { ...current }; if (target === '') {
                                                                    delete next.escalateTo;
                                                                    delete next.escalateAfterFailures;
                                                                    delete next.escalateKeywords;
                                                                }
                                                                else {
                                                                    next.escalateTo = target;
                                                                    if (next.escalateAfterFailures === undefined)
                                                                        next.escalateAfterFailures = 2;
                                                                } return next; }); update({ profiles }); }, children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "\u4E0D\u5347\u7EA7" }), draft.profiles.filter((candidate) => candidate.id.trim() !== '' && candidate.id !== profile.id).map((candidate) => (0, jsx_runtime_1.jsx)("option", { value: candidate.id, children: candidate.id }, candidate.id)), profile.escalateTo !== undefined && profile.escalateTo !== '' && !draft.profiles.some((candidate) => candidate.id === profile.escalateTo) && (0, jsx_runtime_1.jsxs)("option", { value: profile.escalateTo, children: [profile.escalateTo, "\uFF08\u4E0D\u5B58\u5728\uFF09"] })] }) }), profile.escalateTo !== undefined && profile.escalateTo !== '' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)(Field, { label: "\u5931\u8D25\u5347\u7EA7\u9608\u503C", hint: "\u9ED8\u8BA4 2", children: (0, jsx_runtime_1.jsx)("input", { type: "number", min: "1", value: profile.escalateAfterFailures ?? 2, disabled: readOnly, onChange: numeric((value) => updateProfile(index, { escalateAfterFailures: value })) }) }), (0, jsx_runtime_1.jsx)(Field, { label: "\u5347\u7EA7\u5173\u952E\u8BCD", hint: "\u9017\u53F7\u5206\u9694\uFF0C\u7ACB\u5373\u5347\u7EA7", children: (0, jsx_runtime_1.jsx)("input", { value: (profile.escalateKeywords ?? []).join(', '), placeholder: "\u5982 architecture, refactor", disabled: readOnly, onChange: (event) => { const keywords = event.target.value.split(',').map((value) => value.trim()).filter(Boolean); const profiles = draft.profiles.map((current, currentIndex) => { if (currentIndex !== index)
                                                                            return current; const next = { ...current }; if (keywords.length === 0)
                                                                            delete next.escalateKeywords;
                                                                        else
                                                                            next.escalateKeywords = keywords; return next; }); update({ profiles }); } }) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "quota-toggle", style: styles.toggle, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: profile.enabled !== false, disabled: readOnly, onChange: (event) => updateProfile(index, { enabled: event.target.checked }) }), (0, jsx_runtime_1.jsx)("span", { children: "\u542F\u7528\u6B64 profile" })] })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles.mapping, children: [(0, jsx_runtime_1.jsx)("h3", { children: "\u6B64\u4EFB\u52A1\u5728\u6BCF\u4E2A\u6765\u6E90\u4F7F\u7528\u7684\u6A21\u578B" }), prioritySources(draft.sources).map((source, sourceIndex) => { const fields = routeFields(profile.modelBySource[source.id]); const status = eligibility(source, draft.allowPaidFallback); return (0, jsx_runtime_1.jsxs)("div", { className: "quota-mapping-row", style: styles.mappingRow, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsxs)("strong", { children: ["#", source.priority, " ", source.id] }), (0, jsx_runtime_1.jsxs)("small", { children: [source.provider, " \u00B7 ", source.tier] })] }), (0, jsx_runtime_1.jsx)(Field, { label: `${source.id} model / effort`, children: (0, jsx_runtime_1.jsx)(CatalogModelPicker, { provider: source.provider, model: fields.model, effort: fields.reasoningEffort, catalog: catalog, disabled: readOnly, onChange: (model, effort) => { const mapping = { ...profile.modelBySource }; if (model.trim() === '')
                                                                            delete mapping[source.id];
                                                                        else
                                                                            mapping[source.id] = routeValue(model, effort); updateProfile(index, { modelBySource: mapping }); } }) }), (0, jsx_runtime_1.jsx)(Badge, { tone: status.tone, children: status.automatic ? '自动' : '自动跳过' })] }, `${source.id}-${source.priority}-${sourceIndex}`); })] })] }, `${profile.id}-${index}`))] }), (0, jsx_runtime_1.jsxs)("section", { className: "quota-editor-card", style: styles.editorCard, children: [(0, jsx_runtime_1.jsx)("header", { className: "quota-card-header", style: styles.cardHeader, children: (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("p", { style: styles.eyebrow, children: "EFFECTIVE FALLBACK CHAINS" }), (0, jsx_runtime_1.jsx)("h2", { children: "\u5C55\u5F00\u540E\u7684\u5019\u9009\u94FE" }), (0, jsx_runtime_1.jsxs)("p", { style: styles.small, children: ["\u8FD9\u662F\u914D\u7F6E\u6295\u5F71\uFF1A\u5B83\u5C55\u793A priority + profile mapping \u7684\u7ED3\u679C\uFF0C\u4F46\u4E0D\u4EE3\u8868 DSH catalog \u5F53\u524D\u9A8C\u8BC1\u5065\u5EB7\uFF1B\u8BF7\u4F7F\u7528 ", (0, jsx_runtime_1.jsx)("code", { children: "quota_router_status" }), " \u770B\u8FD0\u884C\u65F6 cooldown\u3001ledger \u4E0E usage\u3002"] })] }) }), chains.map(({ profile, candidates }, profileIndex) => (0, jsx_runtime_1.jsxs)("article", { style: styles.chainCard, children: [(0, jsx_runtime_1.jsxs)("header", { children: [(0, jsx_runtime_1.jsxs)("strong", { children: ["#", draft.profiles.indexOf(profile) + 1, " ", profile.id || '未命名任务'] }), profile.enabled === false && (0, jsx_runtime_1.jsx)(Badge, { tone: "muted", children: "\u4E0D\u53C2\u4E0E first-match" })] }), candidates.length === 0 ? (0, jsx_runtime_1.jsx)("p", { style: styles.small, children: "\u6CA1\u6709\u6620\u5C04\u6765\u6E90\u3002" }) : (0, jsx_runtime_1.jsx)("ol", { children: candidates.map((candidate, candidateIndex) => (0, jsx_runtime_1.jsxs)("li", { children: [(0, jsx_runtime_1.jsxs)("code", { children: [candidate.source.provider, "/", candidate.model, candidate.reasoningEffort === '' ? '' : ` (${candidate.reasoningEffort})`] }), (0, jsx_runtime_1.jsxs)("span", { children: ["priority ", candidate.source.priority, " \u00B7 ", candidate.source.tier] }), (0, jsx_runtime_1.jsx)(Badge, { tone: candidate.status.tone, children: candidate.status.reason })] }, `${candidate.source.id}-${candidateIndex}`)) })] }, `${profile.id}-${profileIndex}`))] })] }), (0, jsx_runtime_1.jsxs)("footer", { className: "quota-save-bar", style: styles.saveBar, children: [(0, jsx_runtime_1.jsxs)("div", { children: [dirty ? (0, jsx_runtime_1.jsx)(Badge, { tone: "warning", children: "\u6709\u672A\u4FDD\u5B58\u4FEE\u6539" }) : (0, jsx_runtime_1.jsx)(Badge, { tone: "safe", children: "\u5DF2\u4E0E\u5DF2\u4FDD\u5B58\u914D\u7F6E\u4E00\u81F4" }), (0, jsx_runtime_1.jsx)("span", { style: styles.small, children: "\u914D\u7F6E\u5199\u5165 DSH Settings\uFF1Bprovider\u3001\u51ED\u636E\u3001\u6A21\u578B\u76EE\u5F55\u4E0D\u4F1A\u5728\u6B64\u9875\u9762\u4FEE\u6539\u3002" })] }), (0, jsx_runtime_1.jsxs)("div", { style: styles.actions, children: [(0, jsx_runtime_1.jsx)(Button, { disabled: busy || !dirty, onClick: () => void load(true), children: "\u653E\u5F03\u5E76\u91CD\u65B0\u52A0\u8F7D" }), (0, jsx_runtime_1.jsx)(Button, { variant: "primary", disabled: busy || !snapshot.writable || errors.length > 0 || !dirty, onClick: () => void save(), children: "\u4FDD\u5B58\u7B56\u7565" })] })] }), confirmDelete !== undefined && (0, jsx_runtime_1.jsx)("div", { style: styles.overlay, role: "dialog", "aria-modal": "true", children: (0, jsx_runtime_1.jsxs)("section", { style: styles.dialog, children: [(0, jsx_runtime_1.jsxs)("h2", { children: ["\u5220\u9664\u6765\u6E90 ", confirmDelete.id, "\uFF1F"] }), (0, jsx_runtime_1.jsx)("p", { children: "\u8FD9\u4F1A\u540C\u65F6\u79FB\u9664\u6240\u6709 profile \u5BF9\u8BE5\u6765\u6E90\u7684\u6A21\u578B\u6620\u5C04\u3002\u8BF7\u786E\u8BA4\u540E\u7EE7\u7EED\u3002" }), (0, jsx_runtime_1.jsxs)("div", { style: styles.actions, children: [(0, jsx_runtime_1.jsx)(Button, { onClick: () => setConfirmDelete(undefined), children: "\u53D6\u6D88" }), (0, jsx_runtime_1.jsx)(Button, { variant: "danger", onClick: () => { const source = confirmDelete; const sources = draft.sources.filter((item) => item !== source); const profiles = draft.profiles.map((profile) => { const modelBySource = { ...profile.modelBySource }; delete modelBySource[source.id]; return { ...profile, modelBySource }; }); update({ sources, profiles }); setConfirmDelete(undefined); }, children: "\u786E\u8BA4\u5220\u9664\u6620\u5C04\u548C\u6765\u6E90" })] })] }) })] }) }), confirmDiscard && (0, jsx_runtime_1.jsx)("div", { style: styles.overlay, role: "dialog", "aria-modal": "true", children: (0, jsx_runtime_1.jsxs)("section", { style: styles.dialog, children: [(0, jsx_runtime_1.jsx)("h2", { children: "\u653E\u5F03\u672A\u4FDD\u5B58\u4FEE\u6539\uFF1F" }), (0, jsx_runtime_1.jsx)("p", { children: "\u5F53\u524D\u7F16\u8F91\u5185\u5BB9\u4F1A\u4E22\u5931\uFF0C\u5E76\u6062\u590D\u5230\u6700\u540E\u4FDD\u5B58\u7684\u7B56\u7565\u3002" }), (0, jsx_runtime_1.jsxs)("div", { style: styles.actions, children: [(0, jsx_runtime_1.jsx)(Button, { onClick: () => setConfirmDiscard(false), children: "\u7EE7\u7EED\u7F16\u8F91" }), (0, jsx_runtime_1.jsx)(Button, { onClick: () => { setDraft(normalizeConfig(snapshot.value)); setConfirmDiscard(false); setEditing(false); }, children: "\u653E\u5F03\u4FEE\u6539" })] })] }) })] });
}
function Field({ label, hint, children }) { return (0, jsx_runtime_1.jsxs)("label", { style: styles.field, children: [(0, jsx_runtime_1.jsx)("span", { children: label }), children, hint !== undefined && (0, jsx_runtime_1.jsx)("small", { children: hint })] }); }
const styles = {
    page: { width: '100%', minWidth: 0, maxWidth: 1240, margin: '0 auto', padding: 'clamp(16px, 3vw, 36px)', color: 'var(--dsh-fg, light-dark(#1e293b, #f1f5f9))', fontFamily: 'ui-sans-serif, system-ui, sans-serif', background: 'var(--dsh-bg, transparent)' },
    hero: { display: 'flex', gap: 28, justifyContent: 'space-between', alignItems: 'end', padding: '28px', borderRadius: 14, background: 'color-mix(in srgb, var(--quota-surface, light-dark(#fff, #232324)) 92%, light-dark(#dbeafe, #1e3a8a))', border: '1px solid color-mix(in srgb, var(--quota-border, light-dark(#d7dee8, rgba(255, 255, 255, 0.14))) 76%, light-dark(#93c5fd, #3b82f6))', marginBottom: 18, flexWrap: 'wrap' },
    eyebrow: { letterSpacing: '.12em', fontWeight: 700, fontSize: 11, margin: 0, opacity: .65 }, title: { fontSize: 'clamp(30px, 5vw, 46px)', margin: '5px 0' }, subtitle: { maxWidth: 700, opacity: .8, margin: 0, lineHeight: 1.6 }, heroStats: { display: 'flex', gap: 18, flexWrap: 'wrap' },
    card: { border: '1px solid var(--dsh-border, light-dark(rgba(100,116,139,.28), rgba(255,255,255,.14)))', borderRadius: 14, padding: 'clamp(16px, 2.5vw, 26px)', background: 'var(--dsh-panel, light-dark(#ffffff, #232324))', margin: '18px 0', boxShadow: '0 5px 16px rgba(15,23,42,.04)' }, editorCard: { border: '1px solid var(--dsh-border, light-dark(rgba(100,116,139,.22), rgba(255,255,255,.14)))', borderRadius: 12, padding: 'clamp(16px, 2.2vw, 22px)', background: 'var(--quota-surface-muted, light-dark(#f8fafc, #1b1c1e))', margin: 0, boxShadow: 'none' },
    cardHeader: { display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start', flexWrap: 'wrap', marginBottom: 18 }, ownership: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12, margin: '18px 0' },
    fields: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 14, alignItems: 'end' }, field: { display: 'grid', gap: 5, fontSize: 13, fontWeight: 650 }, ownershipTitle: { fontSize: 16, margin: '9px 0 4px' },
    toggle: { display: 'flex', gap: 8, alignItems: 'center', minHeight: 36, fontSize: 14, fontWeight: 650 }, button: { border: '1px solid var(--dsh-border, light-dark(#94a3b8, rgba(255,255,255,.18)))', background: 'var(--dsh-button, transparent)', color: 'inherit', borderRadius: 9, padding: '8px 13px', cursor: 'pointer', fontWeight: 700 }, primaryButton: { borderColor: '#2563eb', background: '#2563eb', color: '#fff' }, dangerButton: { borderColor: 'light-dark(#fecaca, rgba(248, 113, 113, 0.35))', background: 'light-dark(#fff7f7, rgba(239, 68, 68, 0.14))', color: 'light-dark(#b91c1c, #fca5a5)' }, disabled: { opacity: .45, cursor: 'not-allowed' }, actions: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
    sourceCard: { borderTop: '1px solid var(--dsh-border, light-dark(rgba(100,116,139,.28), rgba(255,255,255,.14)))', padding: '16px 0' }, profileCard: { borderTop: '1px solid var(--dsh-border, light-dark(rgba(100,116,139,.28), rgba(255,255,255,.14)))', padding: '18px 0' }, itemHeader: { display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }, rank: { margin: '0 9px', color: 'light-dark(#4f46e5, #818cf8)' },
    summaryList: { display: 'grid', gap: 0 }, summaryRow: { display: 'grid', gridTemplateColumns: 'minmax(150px,.7fr) minmax(0,2fr)', gap: 16, padding: '14px 0', borderTop: '1px solid var(--dsh-border, light-dark(rgba(100,116,139,.28), rgba(255,255,255,.14)))', minWidth: 0 }, summaryChain: { minWidth: 0 }, summaryRoute: { display: 'inline-flex', gap: 7, alignItems: 'center', margin: '0 8px 6px 0', maxWidth: '100%' }, mapping: { marginTop: 18 }, mappingRow: { display: 'grid', gridTemplateColumns: 'minmax(150px,.8fr) minmax(0,1.2fr) auto', gap: 12, alignItems: 'center', borderTop: '1px dashed var(--dsh-border, light-dark(rgba(100,116,139,.28), rgba(255,255,255,.14)))', padding: '12px 0' }, catalogFields: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(130px,.5fr)', gap: 8, minWidth: 0 }, chainCard: { borderTop: '1px solid var(--dsh-border, light-dark(rgba(100,116,139,.28), rgba(255,255,255,.14)))', padding: '14px 0' },
    badge: { display: 'inline-flex', width: 'fit-content', alignItems: 'center', borderRadius: 999, padding: '3px 8px', fontSize: 11, fontWeight: 750, whiteSpace: 'nowrap' }, safe: { color: 'light-dark(#047857, #6ee7b7)', background: 'light-dark(rgba(16,185,129,.14), rgba(16,185,129,.22))' }, warning: { color: 'light-dark(#a16207, #fcd34d)', background: 'light-dark(rgba(245,158,11,.16), rgba(245,158,11,.22))' }, mutedBadge: { color: 'light-dark(#475569, #cbd5e1)', background: 'light-dark(rgba(100,116,139,.14), rgba(148,163,184,.2))' }, danger: { color: 'light-dark(#b91c1c, #fca5a5)', background: 'light-dark(rgba(239,68,68,.14), rgba(239,68,68,.24))' },
    small: { fontSize: 12, opacity: .7, lineHeight: 1.5, margin: '4px 0' }, notice: { padding: '12px 14px', background: 'light-dark(rgba(59,130,246,.13), rgba(59,130,246,.2))', border: '1px solid light-dark(rgba(59,130,246,.28), rgba(96,165,250,.35))', borderRadius: 10 }, paidAlert: { padding: '14px', borderRadius: 12, border: '1px solid light-dark(rgba(245,158,11,.4), rgba(251,191,36,.38))', background: 'light-dark(rgba(245,158,11,.1), rgba(245,158,11,.16))', margin: '16px 0' }, error: { padding: '12px 16px', borderRadius: 10, background: 'light-dark(rgba(239,68,68,.1), rgba(239,68,68,.16))', border: '1px solid light-dark(rgba(239,68,68,.25), rgba(248,113,113,.35))', margin: '14px 0' },
    saveBar: { position: 'sticky', bottom: 12, zIndex: 4, display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '12px 16px', border: '1px solid var(--dsh-border, light-dark(#94a3b8, rgba(255,255,255,.16)))', borderRadius: 13, background: 'var(--dsh-panel, light-dark(#fff, #232324))', boxShadow: '0 12px 28px rgba(15,23,42,.18)' }, overlay: { position: 'fixed', inset: 0, zIndex: 30, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(15,23,42,.5)' }, dialog: { maxWidth: 480, padding: 24, borderRadius: 16, background: 'var(--dsh-panel, light-dark(#fff, #232324))', color: 'var(--dsh-fg, light-dark(#172033, #f1f5f9))', border: '1px solid var(--dsh-border, light-dark(#d7dee8, rgba(255,255,255,.14)))', boxShadow: '0 24px 64px rgba(15,23,42,.35)' },
};
},
"./receipt-store": (module, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSessionReceiptStore = createSessionReceiptStore;
async function defaultFetcher(sessionId) {
    const query = new URLSearchParams({ sessionId });
    const response = await fetch(`/_dsh/quota-router/receipts?${query.toString()}`, { headers: { Accept: 'application/json' } });
    const payload = await response.json();
    if (!response.ok || !payload.ok || payload.value === undefined)
        throw new Error(payload.error?.message ?? 'Route receipts are unavailable');
    return payload.value;
}
function createSessionReceiptStore(sessionId, fetcher = defaultFetcher, pollMs = 2_000) {
    let state = { status: 'loading' };
    let generation = 0;
    let disposed = false;
    let timer;
    const listeners = new Set();
    const startPolling = () => {
        if (disposed || pollMs <= 0 || timer !== undefined)
            return;
        timer = setInterval(() => { void refresh(); }, pollMs);
    };
    const stopPolling = () => {
        if (timer === undefined)
            return;
        clearInterval(timer);
        timer = undefined;
    };
    const notify = () => { for (const listener of listeners)
        listener(); };
    const refresh = async () => {
        if (disposed)
            return;
        const current = ++generation;
        if (state.status !== 'loading')
            state = { status: 'loading', ...(state.snapshot === undefined ? {} : { snapshot: state.snapshot }) };
        try {
            const snapshot = await fetcher(sessionId);
            if (disposed || current !== generation)
                return;
            state = { status: 'ready', snapshot };
        }
        catch (error) {
            if (disposed || current !== generation)
                return;
            state = { status: 'error', ...(state.snapshot === undefined ? {} : { snapshot: state.snapshot }), error: error instanceof Error ? error.message : String(error) };
        }
        notify();
    };
    return {
        getSnapshot: () => state,
        refresh,
        subscribe: (listener) => {
            listeners.add(listener);
            if (listeners.size === 1)
                startPolling();
            return () => { listeners.delete(listener); if (listeners.size === 0)
                stopPolling(); };
        },
        dispose: () => { disposed = true; generation += 1; listeners.clear(); stopPolling(); },
    };
}
},
"./RouteReceiptView": (module, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RouteReceiptView = RouteReceiptView;
const jsx_runtime_1 = __quotaRequire("react/jsx-runtime");
const react_1 = __quotaRequire("react");
const receipt_store_1 = __quotaRequire("./receipt-store");
function statusLabel(state) {
    if (state.status === 'loading')
        return 'Loading route receipt…';
    if (state.status === 'error')
        return 'Route receipt unavailable';
    return state.snapshot.completeness === 'truncated' ? 'Partial in-process receipt' : 'Session route receipt';
}
function RouteReceiptView({ sessionId, store: injected }) {
    const [localStore] = (0, react_1.useState)(() => injected === undefined ? (0, receipt_store_1.createSessionReceiptStore)(String(sessionId)) : undefined);
    const store = injected ?? localStore;
    const state = (0, react_1.useSyncExternalStore)(store.subscribe, store.getSnapshot, store.getSnapshot);
    (0, react_1.useEffect)(() => {
        void store.refresh();
        return () => { if (injected === undefined)
            store.dispose(); };
    }, [injected, store]);
    const snapshot = state.snapshot;
    return (0, jsx_runtime_1.jsxs)("main", { "aria-label": "Route Receipt", style: { maxWidth: 980, margin: '0 auto', padding: 24, colorScheme: 'light dark', color: 'var(--dsh-fg, light-dark(#102a3a, #f1f5f9))', fontFamily: 'ui-sans-serif, system-ui, sans-serif' }, children: [(0, jsx_runtime_1.jsxs)("header", { style: { display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start', borderBottom: '2px solid currentColor', paddingBottom: 18 }, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("p", { style: { margin: 0, fontFamily: 'ui-monospace, monospace', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', opacity: .65 }, children: "DSH ROUTE RECEIPT" }), (0, jsx_runtime_1.jsx)("h1", { style: { margin: '6px 0', fontFamily: 'Georgia, serif', fontSize: 32 }, children: "Session resources" }), (0, jsx_runtime_1.jsxs)("p", { style: { margin: 0, opacity: .7 }, children: ["Session ", (0, jsx_runtime_1.jsx)("code", { children: String(sessionId) })] })] }), (0, jsx_runtime_1.jsx)("div", { role: "status", style: { padding: '8px 10px', border: '1px solid currentColor', fontFamily: 'ui-monospace, monospace', fontSize: 12 }, children: statusLabel(state) })] }), state.status === 'loading' && snapshot === undefined && (0, jsx_runtime_1.jsx)("p", { role: "status", children: "Loading receipts from this DSH session\u2026" }), state.status === 'error' && (0, jsx_runtime_1.jsx)("p", { role: "alert", style: { padding: 12, background: 'light-dark(rgba(220, 100, 40, .12), rgba(239, 68, 68, .18))' }, children: state.error }), snapshot !== undefined && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("section", { "aria-label": "Receipt summary", style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 1, margin: '24px 0', background: 'currentColor' }, children: Object.entries({ turns: snapshot.summary.turns, selected: snapshot.summary.selected, retries: snapshot.summary.retries, fallbacks: snapshot.summary.fallbacks, completed: snapshot.summary.completed, failed: snapshot.summary.failed }).map(([label, value]) => (0, jsx_runtime_1.jsxs)("div", { style: { padding: 14, background: 'var(--dsh-panel, light-dark(#fff, #232324))' }, children: [(0, jsx_runtime_1.jsx)("strong", { style: { display: 'block', fontSize: 22, fontVariantNumeric: 'tabular-nums' }, children: value }), (0, jsx_runtime_1.jsx)("span", { style: { fontSize: 11, textTransform: 'uppercase', opacity: .65 }, children: label })] }, label)) }), Object.keys(snapshot.usageByTier).length > 0 && (0, jsx_runtime_1.jsxs)("section", { "aria-label": "Usage by source tier", style: { margin: '0 0 20px' }, children: [(0, jsx_runtime_1.jsx)("h2", { style: { fontSize: 18 }, children: "Resource usage" }), (0, jsx_runtime_1.jsx)("div", { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 8 }, children: Object.entries(snapshot.usageByTier).map(([tier, usage]) => (0, jsx_runtime_1.jsxs)("div", { style: { border: '1px solid var(--dsh-border, light-dark(#b9ced5, rgba(255,255,255,0.16)))', padding: 12 }, children: [(0, jsx_runtime_1.jsx)("strong", { children: tier }), (0, jsx_runtime_1.jsxs)("p", { style: { margin: '4px 0 0', fontFamily: 'ui-monospace, monospace', fontSize: 12 }, children: ["in ", usage.inputTokens, " \u00B7 out ", usage.outputTokens, " \u00B7 cache ", usage.cacheReadTokens + usage.cacheWriteTokens, " \u00B7 reasoning ", usage.reasoningTokens] })] }, tier)) })] }), snapshot.completeness !== 'complete-in-process' && (0, jsx_runtime_1.jsxs)("p", { role: "note", style: { padding: 12, border: '1px solid light-dark(#b97712, rgba(251, 191, 36, 0.4))', background: 'light-dark(rgba(190, 130, 20, .12), rgba(245, 158, 11, .18))' }, children: ["This receipt is ", snapshot.completeness, "; retained events: ", snapshot.receipts.length, ". It is not a durable billing record."] }), snapshot.turns.length === 0 ? (0, jsx_runtime_1.jsx)("p", { role: "status", children: "No routing events recorded for this session yet." }) : (0, jsx_runtime_1.jsx)("section", { "aria-label": "Route timeline", style: { display: 'grid', gap: 12 }, children: snapshot.turns.map((turn) => (0, jsx_runtime_1.jsxs)("article", { style: { border: '1px solid var(--dsh-border, light-dark(#b9ced5, rgba(255,255,255,0.16)))', padding: 16, background: 'var(--dsh-panel, light-dark(#fff, #232324))' }, children: [(0, jsx_runtime_1.jsxs)("header", { style: { display: 'flex', justifyContent: 'space-between', gap: 12 }, children: [(0, jsx_runtime_1.jsxs)("strong", { children: ["Turn ", turn.turnId, turn.profileId === undefined ? '' : ` · ${turn.profileId}`] }), (0, jsx_runtime_1.jsx)("span", { children: turn.status })] }), (0, jsx_runtime_1.jsxs)("p", { style: { margin: '6px 0', opacity: .75 }, children: [turn.firstRoute ?? 'Unknown', turn.finalRoute === undefined || turn.finalRoute === turn.firstRoute ? '' : ` → ${turn.finalRoute}`] }), (0, jsx_runtime_1.jsx)("ol", { style: { margin: '10px 0 0', paddingLeft: 22 }, children: turn.events.map((event) => (0, jsx_runtime_1.jsxs)("li", { children: [(0, jsx_runtime_1.jsx)("code", { children: event.eventType }), " ", (0, jsx_runtime_1.jsx)("small", { children: event.occurredAt }), event.failureCode === undefined ? '' : ` · ${event.failureCode}`] }, event.eventId)) })] }, turn.turnId)) })] })] });
}
}};
var __quotaModules = {};
var __quotaRequire = (id) => {
  if (!Object.hasOwn(__quotaFactories, id)) return require(id);
  if (!Object.hasOwn(__quotaModules, id)) {
    var local = { exports: {} }; __quotaModules[id] = local;
    __quotaFactories[id](local, local.exports);
  }
  return __quotaModules[id].exports;
};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inject = exports.name = void 0;
exports.apply = apply;
const catalog_1 = __quotaRequire("./catalog");
const receipt_store_1 = __quotaRequire("./receipt-store");
const RouteReceiptView_1 = __quotaRequire("./RouteReceiptView");
const Settings_1 = __quotaRequire("./Settings");
exports.name = '@liyuk/dsh-quota-router/client';
exports.inject = ['slots', 'remote', 'remote.llm'];
function apply(ctx) {
    let generation = 0;
    let state = {};
    const listeners = new Set();
    const notify = () => { for (const listener of listeners)
        listener(); };
    const refresh = async () => {
        const current = ++generation;
        try {
            const next = await (0, catalog_1.loadLocalCatalog)(ctx.remote);
            if (current !== generation)
                return;
            state = { catalog: next };
        }
        catch (error) {
            if (current !== generation)
                return;
            state = { ...state, error: error instanceof Error ? error.message : String(error) };
        }
        notify();
    };
    const view = () => ({ getSnapshot: () => state, refresh, subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); } });
    ctx.effect(() => {
        void refresh();
        const remote = ctx.remote;
        const disposeAdapters = remote.$on('llm/adapters-updated', () => { void refresh(); });
        const disposeSettings = remote.$on('settings/document-updated', () => { void refresh(); });
        const disposeReset = ctx.on('connection/reset', () => { void refresh(); });
        return () => { disposeAdapters(); disposeSettings(); disposeReset(); generation += 1; };
    }, 'dsh-quota-router: local model catalog');
    ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'quota-router',
        order: 45,
        label: 'Quota Router',
        inject: () => ({ catalog: view() }),
    }, Settings_1.QuotaRouterSettings));
    ctx.slots.inject('conversation.view', () => ctx.slots.register({
        name: 'conversation.view',
        id: 'quota-router-receipt',
        order: 20,
        label: 'Route Receipt',
        inject: (sessionId) => ({ store: (0, receipt_store_1.createSessionReceiptStore)(sessionId) }),
    }, RouteReceiptView_1.RouteReceiptView));
}
return module.exports; } });
//# sourceMappingURL=client.js.map
