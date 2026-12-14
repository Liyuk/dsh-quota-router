# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

[2.0.0]: https://github.com/Liyuk/dsh-quota-router/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/Liyuk/dsh-quota-router/releases/tag/v1.0.0
