# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.2] - 2026-12-18

### Added

- Zero-CDN interactive routing simulator (`web/`, `docs/index.html` for GitHub Pages) with live candidate chain projection, state-machine trace, route receipt timeline, fault injection (including `402 / ACCOUNT_QUOTA` and `400 / CONTENT_REFUSED`), and YAML export.
- `stableCooldownMs` global policy option (default `900000` ms = 15 min; `0` disables cross-turn cooldown) so stable quota/billing/auth failures cool down the failing route across turns while still falling back immediately within the turn.
- Session-pin request header forwarding (`sources[].sessionPinHeader`, defaulting to `'x-free-router-session'` for `provider: 'free-best-router'`, `""` to opt out) via `llm-pi-ai/request-headers` for `sticky` profiles on non-auxiliary requests.
- `refused` Route Receipt type and `summary.refusals` counter in `projectSessionReceipt` for content-policy / safety-filter refusals (`CONTENT_REFUSED`, `CONTENT_FILTER`, or 400 / `INVALID_REQUEST` content-policy messages).
- Web Settings UI controls for `stableCooldownMs` and per-source `sessionPinHeader`.

### Fixed

- Classified HTTP `402`, `ACCOUNT_QUOTA`, `ACCOUNT_SIGN_IN_REQUIRED`, `ACCOUNT_TOKEN_INVALID`, `HTTP_402`, `PAYMENT_REQUIRED`, `BILLING`, and 400 / `INVALID_REQUEST` billing/quota messages (`credit balance is too low`, `insufficient balance`, `insufficient_quota`) as `stable` failures.
- Fixed escalation failure-count bug: `other` failures (such as 400 content refusals) no longer increment `state.failures` toward `escalateAfterFailures`.
- Upgraded DSH devDependencies to `0.3.0-rc.4` (keeping `@deepseek-ai/dsh-client-runtime` at `0.1.1-rc.2`).

## [2.0.1] - 2026-12-14

### Added

- Added v2.0 policy controls to the Web Settings UI (`sessionCacheAffinity`, `notifyOnSwitch`, `dailyTokenBudget`, `budgetAction`, `budgetTimezone`, `persistence.path`, per-source `schedule`, per-profile `sticky` and `escalateTo` / `escalateAfterFailures` / `escalateKeywords`).
- Added `light-dark(...)` and host CSS variable theme compatibility across `Settings.tsx`, `SettingsStyles.ts`, and `RouteReceiptView.tsx`.

### Fixed

- Marked `Config` top-level fields `.volatile()` for DSH `0.3.0-rc.2` `SettingsForms` projection and added `unwrapVolatile()` / `unwrapConfig()` in `resolveConfig()` to unwrap Cordis/Schemastery volatile cells (fixes HTTP 503 on `/_dsh/quota-router/settings`).
- Fixed Plugins page component configure `<main>` 72px flex collapse, button text wrapping, summary/chain spacing, single-column header alignment, and `remote.llm` client inject declaration.

## [2.0.0] - 2026-12-14

### Breaking / Compatibility

- Upgraded for DSH `v0.2.3+ / v0.3.0-rc.2` & React 19 (`^19.3.1`).
- Added `@deepseek-ai/schemastery` (`>=3.18.4 <4.0.0`) as a peer dependency.
- Updated client bundle to use the `@deepseek-ai/dsh-client-ui-slots/client` dynamic client entry.
- Declared `engines.dsh: ">=0.2.3-alpha.2 <0.4.0"`.

### Added

- Bundled `configure-quota-router` setup skill (`@deepseek-ai/dsh-skill`).
- Peak-hour / time-window scheduling (`sources[].schedule`: `cn-deepseek-peak` preset, custom `windows`, `holidays` / `workdays` overrides, `deprioritize` vs `block`).
- Session prompt-cache affinity (`sessionCacheAffinity` / `profiles[].sticky`).
- Daily token budgets (`dailyTokenBudget`, `budgetAction`, `budgetTimezone`, optional JSONL `persistence.path`).
- Vertical capability escalation (`escalateTo`, `escalateAfterFailures`, `escalateKeywords`).
- `Retry-After`-aware adaptive cooldowns (clamped to `5_000..600_000` ms).
- Optional switch notice (`notifyOnSwitch`) and `quota-router/switch` event.
- Provider Pool Cookbook (`docs/provider-pool-cookbook.md`).

### Fixed

- OpenRouter `INVALID_REQUEST` ("no allowed providers are available for the selected model") is now classified as a `stable` failure for immediate fallback.

## [1.0.0] - 2026-08-21

### Added

- Initial v1.0.0 release: orthogonal source-chain × task profiles, per-turn route identity, health-aware cooldown/fallback, idempotent Route Receipts, subtask model leases, and DSH Settings Web UI.

[2.0.2]: https://github.com/Liyuk/dsh-quota-router/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/Liyuk/dsh-quota-router/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/Liyuk/dsh-quota-router/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/Liyuk/dsh-quota-router/releases/tag/v1.0.0
