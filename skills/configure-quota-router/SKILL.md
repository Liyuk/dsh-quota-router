---
name: configure-quota-router
description: "Configure @liyuk/dsh-quota-router multi-source model routing, quota tiers, peak-hour deprioritization, and fallback chains. 配置多源路由 / 配额路由 / 峰谷避险 / configure quota router / setup model routing / fallback."
---

# Configure Quota Router (`@liyuk/dsh-quota-router`)

Guide the user through setting up `quota-router` multi-source model routing in DeepSeek Harness (DSH). Follow these steps in order:

## Step 1: Inspect Configured Providers & Models

Inspect DSH's currently configured LLM providers and available models (from DSH settings / LLM adapters). List each discovered `provider` ID and its available `model` IDs so the user has an accurate inventory of what is already active in DSH.

If no providers are configured yet, inform the user and ask them to configure at least one DSH LLM provider first.

## Step 2: Classify Sources by Tier & Priority

For each discovered provider/source, propose (or ask the user to confirm) its **cost/quota tier** and **priority** (lower number = tried first, starting at `1`):

- `free` — Free-tier or zero-cost APIs / local models (highest preference by default).
- `subscription` — Fixed monthly/yearly coding plans or subscriptions.
- `unlimited` — Unmetered or flat-rate endpoints.
- `quota` — Shared or capped token pools / credit grants.
- `paid` — Pay-as-you-go metered APIs (only auto-selected as fallback when `allowPaidFallback: true` is explicitly enabled).

Ask the user to adjust the priority order or exclude any provider they do not want in automatic routing.

## Step 3: Propose Optional Routing Policies

Ask/propose whether to enable the following optimizations:

1. **CN DeepSeek Peak-Hour Deprioritization** (`schedule.preset: "cn-deepseek-peak"`):
   - Applies to official DeepSeek sources.
   - Deprioritizes official DeepSeek during peak hours (**Mon–Fri 09:00–12:00 & 14:00–18:00 `Asia/Shanghai`**) so traffic prefers secondary/free/subscription sources first, while keeping official DeepSeek as fallback or off-peak primary.
2. **Prompt Cache Affinity** (`sessionCacheAffinity: true`):
   - Sticks a session to its currently healthy route to preserve KV/prompt cache hit rates across turns, only switching on failure, cooldown, or budget/schedule constraints.
3. **Daily Token Budget** (`dailyTokenBudget`):
   - Optional daily token cap (e.g., per-source or global budget) to prevent unexpected overage.

## Step 4: Draft Configuration & Show Candidate Chain

Draft the `quota-router` settings configuration (JSON or YAML) containing:

- Top-level flags (`enabled: true`, `allowPaidFallback`, `sessionCacheAffinity`, `dailyTokenBudget`, `notifyOnSwitch`, etc., as chosen).
- `sources`: array of `{ id, provider, name, tier, priority, enabled, autoEligible, schedule? }`.
- `profiles`: task profiles such as `coding`, `hard-coding`, `reasoning`, `quick`, and `default`, each with `keywords`, `modelBySource` mapping each source ID to its target `model` (and optional `reasoningEffort`), and optional vertical escalation fields (`escalateTo`, `escalateAfterFailures`, `escalateKeywords`).

Display the **full resolved candidate chain order** for each profile clearly (e.g. `1. [free] providerA/modelX -> 2. [subscription] providerB/modelY -> 3. [paid] providerC/modelZ`), noting any peak-hour schedule or `allowPaidFallback` rules.

## Step 5: Confirm Before Writing

**Always ask the user for explicit confirmation before writing or applying any settings.** Only persist the `quota-router` settings after the user reviews and approves the drafted configuration.
