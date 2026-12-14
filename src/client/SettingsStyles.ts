const STYLE_ID = '@liyuk/dsh-quota-router/settings'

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
`

export function installQuotaRouterStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null
  if (style === null) {
    style = document.createElement('style')
    style.id = STYLE_ID
    style.textContent = CSS
    document.head.append(style)
  }
  return () => style?.remove()
}
