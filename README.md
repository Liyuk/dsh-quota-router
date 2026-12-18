# dsh-quota-router

[![npm](https://img.shields.io/npm/v/%40liyuk%2Fdsh-quota-router)](https://www.npmjs.com/package/@liyuk/dsh-quota-router)
[![GitHub Release](https://img.shields.io/github/v/release/Liyuk/dsh-quota-router)](https://github.com/Liyuk/dsh-quota-router/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![DSH Compatibility](https://img.shields.io/badge/DSH-%3E%3D0.2.3--alpha.2%20%3C0.4.0-blueviolet)](./package.json)

A policy-only multi-source model router for DeepSeek Harness.

> **[Try it in your browser / 在线模拟器 → https://liyuk.github.io/dsh-quota-router/](https://liyuk.github.io/dsh-quota-router/)**

**v2.0.0** upgrades the policy-only router for DSH `v0.2.3+ / v0.3.0` & React 19, adding peak-hour scheduling, session prompt-cache affinity, daily token budgets, and a bundled setup skill.

```bash
dsh plugin add @liyuk/dsh-quota-router
```

📖 **[Provider Pool Cookbook → docs/provider-pool-cookbook.md](./docs/provider-pool-cookbook.md)** · **[Configuration Reference → docs/configuration.md](./docs/configuration.md)** · **[CHANGELOG](./CHANGELOG.md)** · **[项目详解 → docs/PROJECT.md](./docs/PROJECT.md)** · **[工程设计与算法文章 → docs/blog-quota-router-engineering.md](./docs/blog-quota-router-engineering.md)**

## What's new in v2.0.0

- **DSH `v0.2.3+ / v0.3.0` & React 19 compatibility**: Updated peer dependencies, Web Settings UI bundle, and Cordis/DSH lifecycle integration.
- **Bundled one-click setup skill (`configure-quota-router`)**: Guided skill that inspects your configured DSH providers, classifies cost tiers, and drafts a safe routing policy.
- **Peak-hour / time-window scheduling (`sources[].schedule`)**: Built-in `cn-deepseek-peak` preset (Mon–Fri `09:00–12:00` & `14:00–18:00` `Asia/Shanghai`) plus custom time windows, `holidays` / `workdays` overrides, and `deprioritize` vs `block` actions.
- **Prompt cache affinity (`sessionCacheAffinity` / `profiles[].sticky`)**: Pins a session+profile to its healthy route across turns to preserve KV/prompt cache hit rates, falling forward automatically on failure, cooldown, schedule block, or budget exhaustion. When `sticky` is active, sources with `sessionPinHeader` (default `'x-free-router-session'` for `free-best-router`) automatically forward a stable session-pinning header on primary LLM requests.
- **402 / account-quota cooldowns (`stableCooldownMs`)**: Classifies HTTP 402, account-quota/billing errors, and 400 billing messages as `stable` failures with configurable cross-turn cooldown (`900000` ms default), while keeping 400 content refusals (`refused` receipt) from counting toward escalation.
- **Daily token budget (`dailyTokenBudget`)**: Per-source or per-tier daily token caps with `budgetAction` (`block` or `warn`), `budgetTimezone` rollover, and optional JSONL persistence (`persistence.path`).
- **Vertical capability escalation (`escalateTo`, `escalateAfterFailures`, `escalateKeywords`)**: Automatically escalate a profile to a higher-capability profile on repeated/exhausted failures or matching escalation keywords.
- **`Retry-After`-aware adaptive cooldowns**: Honors upstream `Retry-After` / `retryAfterMs` hints (clamped to 5s–10m) when opening transient failure cooldowns.
- **Optional switch notice (`notifyOnSwitch`)**: Logs and emits a switch notice when routing falls back, enters cooldown, or escalates.

See [`docs/configuration.md`](./docs/configuration.md) for all policy fields and [`docs/provider-pool-cookbook.md`](./docs/provider-pool-cookbook.md) for multi-pool setups.

It routes a user message to a named task profile, then selects the first healthy, auto-eligible source on that profile's candidate chain. The chain is built from a **global source priority list** (`sources`) combined with a **per-task model mapping** (`profiles[].modelBySource`) — two orthogonal dimensions. This is designed for a "cost-source 薅羊毛" workflow across mixed **free / subscription / unlimited / low-price / manual emergency** model sources.

## Why it exists

A normal `keyword → target + fallback` Router cannot reliably express:

```text
coding:      opencode-go/mimo-v2.5 → token-share/gpt-5.6-luna
hard coding: opencode-go/mimo-v2.5 → token-share/gpt-5.6-terra
```

Both rules have the same primary route, so a fallback inferred only from the current session header loses the original task identity. quota-router retains profile + candidate identity per **turn** and moves along that exact chain.

## Safety model

- Only DSH-native registered providers/models are used; no adapters or credentials are owned here.
- Global `sources.priority` is the only source-order authority; `sourceTier` is explanatory metadata, never a hidden reorder rule.
- `manual` and `emergency` candidates are never selected automatically; `paid` candidates require the explicit `allowPaidFallback: true` opt-in.
- Stable quota/auth failures advance immediately; transient failures respect normal retries until a configurable threshold opens a cooldown.
- Context compaction is configured and triggered independently by DSH; this plugin never rewrites session history.
- If all candidates are exhausted, the original failure path remains intact.

See [`docs/configuration.md`](./docs/configuration.md) for every editable policy field, [`docs/provider-pool-cookbook.md`](./docs/provider-pool-cookbook.md) for combining provider pools with peak-hour & budget policies, [`docs/strategy.md`](./docs/strategy.md) for multi-source/task-decomposition recommendations, [`docs/task-aware-routing-plan.md`](./docs/task-aware-routing-plan.md) for the task-aware API, and [`examples/quota-router.example.yaml`](./examples/quota-router.example.yaml) for a safe starting configuration. The task-aware layer narrows quota-router to model selection for already-split subtasks; it does not add a Planner, tool lazy-loading, context compaction, or cross-Harness orchestration. [`REQUIREMENTS.md`](./REQUIREMENTS.md) is the implementation and state-machine reference.

## Settings page

With the package enabled in a DSH Web profile, **Settings → Quota Router** opens the dedicated configuration page. It edits the live `quota-router` settings namespace and provides:

- global retry, cooldown, and ledger controls;
- global source priority editing;
- profile keyword and `modelBySource` editing;
- an expanded source-chain/fallback preview.

The page previews configuration only. Native provider/model availability, active cooldowns, route decisions, and usage stay host-side; inspect runtime observability through the read-only `quota_router_status` tool.

## Development

```bash
pnpm install
pnpm test
pnpm run check
pnpm run build
```

Published on npm as [`@liyuk/dsh-quota-router`](https://www.npmjs.com/package/@liyuk/dsh-quota-router); source lives at [Liyuk/dsh-quota-router](https://github.com/Liyuk/dsh-quota-router). See [`docs/RELEASE-1.0.0.md`](./docs/RELEASE-1.0.0.md) for the community-facing update.
