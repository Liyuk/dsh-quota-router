# Quota Router configuration

`dsh-quota-router` is a **policy plugin**. It chooses among routes that DSH already knows; it never creates providers, stores credentials, or guesses model capabilities.

Use **Settings → Quota Router** in DSH Web to edit the policy, or configure the `quota-router` namespace in DSH settings.

## Ownership boundaries

| Area | Owner | Editable in Quota Router |
| --- | --- | --- |
| Source order, task profiles, model mappings | You | Yes |
| Retry threshold, cooldown duration, ledger limit | You | Yes |
| Profile matching, forward-only fallback, cooldown algorithm | Plugin | No |
| Provider registration, credentials, model catalog | DSH Models | No |
| Model reasoning-effort support and adapter retry | DSH | No |
| Context compaction | DSH `compaction-basic` | No |

`quota_router_status` is a runtime diagnostic tool. It reports decisions, active cooldowns, and source-tier usage; it is not a provider or credential manager.

## Minimal safe configuration

```yaml
quota-router:
  enabled: true
  transientFailureThreshold: 2
  cooldownMs: 60000
  allowPaidFallback: false

  sources:
    - id: opencode-go
      provider: opencode-go
      tier: subscription
      priority: 1
      autoEligible: true
    - id: token-share
      provider: token-share
      tier: free
      priority: 2
      autoEligible: true
    - id: starchasing
      provider: starchasing
      tier: paid
      priority: 3
      autoEligible: true

  profiles:
    - id: coding
      keywords: ["写代码", "修复", "bug", "fix", "code"]
      modelBySource:
        opencode-go: mimo-v2.5
        token-share: gpt-5.6-luna
        starchasing: gpt-5.6-terra
```

`allowPaidFallback: false` is the safe default. A `paid` source may be mapped in profiles and shown in the chain preview, but it is automatically skipped until you explicitly enable paid fallback. `manual` and `emergency` sources are always skipped automatically.

## Fields

### Global policy

| Field | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | Turns policy routing on/off. Disabled leaves DSH defaults unchanged. |
| `matchCase` | `false` | Whether profile keyword matching is case sensitive. |
| `transientFailureThreshold` | `2` | Same source-route transient failures required before cooldown/fallback. |
| `cooldownMs` | `60000` | How long a transiently failing source-route is skipped. |
| `ledgerLimit` | `200` | In-memory decision history size. |
| `allowPaidFallback` | `false` | Explicit global approval for automatically selecting `tier: paid` sources. |
| `sessionCacheAffinity` | `false` | Enables session-level prompt cache affinity (sticky routing) by default across profiles. |
| `dailyTokenBudget` | `{}` | Daily token budgets (input + output tokens) keyed by `sourceId` or `tier`. |
| `budgetAction` | `'block'` | Action when a daily token budget is reached: `'block'` (skip source) or `'warn'` (log warning and allow). |
| `budgetTimezone` | `'UTC'` | IANA timezone used for daily budget day rollover (e.g. `'Asia/Shanghai'`, `'America/Los_Angeles'`). |
| `persistence.path` | `undefined` | Optional file path to a JSONL file for persisting daily token budget usage across restarts. |
| `notifyOnSwitch` | `false` | Logs and emits a switch notice when routing falls back, enters cooldown, or escalates. |

### Sources

A source is a named reference to a DSH provider.

| Field | Meaning |
| --- | --- |
| `id` | Stable key used by `profiles[].modelBySource`. Do not casually rename it. |
| `provider` | A provider ID already registered in DSH Models. |
| `name` | Optional display label. |
| `tier` | Your policy label: `free`, `subscription`, `unlimited`, `quota`, `payg`, `paid`, `manual`, or `emergency`. It never changes order itself. |
| `priority` | Lower number is tried first. Keep priorities unique. |
| `enabled` | Disables the source entirely. |
| `autoEligible` | Allows automatic selection, subject to paid/manual/emergency safety rules. |
| `schedule` | Optional peak-hour / time-window scheduling policy (`preset`, `windows`, `action`, `peakPriority`, `holidays`, `workdays`). |

#### Source scheduling (`sources[].schedule`)

Use `schedule` to avoid peak hours or enforce maintenance windows on a source:

| Field | Default | Meaning |
| --- | --- | --- |
| `preset` | `undefined` | Built-in schedule preset. Currently supports `'cn-deepseek-peak'` (Mon–Fri `09:00–12:00` and `14:00–18:00` in `Asia/Shanghai`). |
| `windows` | `undefined` | Custom time windows: array of `{ days?, start, end, timezone? }`. `days` uses `0` (Sun) .. `6` (Sat); `start`/`end` use 24h `HH:MM` (`end` may be `'24:00'`); `timezone` defaults to `'UTC'`. |
| `action` | `'deprioritize'` | `'deprioritize'` lowers the source's effective priority during active windows so other healthy sources are tried first; `'block'` skips the source completely during active windows. |
| `peakPriority` | `1000 + source.priority` | Effective priority used when `action: 'deprioritize'` and the source is in a peak window. |
| `holidays` | `undefined` | Array of `'YYYY-MM-DD'` dates treated as non-workdays for `'cn-deepseek-peak'` even on Mon–Fri. |
| `workdays` | `undefined` | Array of `'YYYY-MM-DD'` dates treated as workdays for `'cn-deepseek-peak'` even on weekends (takes precedence over `holidays`). |

A source is healthy only when its DSH-native provider/model route has passed runtime validation and is not in cooldown. The configuration preview does not claim live health.

### Profiles

Profiles are evaluated in declaration order. The first enabled profile with any matching keyword wins.

| Field | Meaning |
| --- | --- |
| `id` | Stable task-policy identity used in the decision ledger. |
| `enabled` | Whether this profile participates in matching. |
| `keywords` | Ordered-profile substring triggers; place specific profiles before broad ones. |
| `reasoningEffort` | Optional default passed to DSH, subject to native DSH validation. |
| `sticky` | Optional boolean overriding global `sessionCacheAffinity` for this profile. |
| `escalateTo` | Optional target profile ID to vertically escalate to on repeated/exhausted failures or `escalateKeywords`. |
| `escalateAfterFailures` | Number of turn failures before escalating to `escalateTo` (defaults to `2` when `escalateTo` is set). |
| `escalateKeywords` | Optional keywords that immediately trigger vertical escalation to `escalateTo` during pre-step matching. |
| `modelBySource` | Source ID → model ID or `{ model, reasoningEffort }`. Missing sources simply do not enter this profile's chain. |

### Prompt cache affinity (`sessionCacheAffinity` & `profiles[].sticky`)

When sticky routing is enabled for a profile (`profile.sticky ?? config.sessionCacheAffinity`), the router pins each `(sessionId, profileId)` pair to the last healthy source it used. Subsequent turns reuse that same source to maximize KV/prompt cache hit rates. If the pinned source fails, enters cooldown, becomes schedule-blocked, or exceeds its daily token budget, the sticky pin is cleared and the router falls forward to the next eligible candidate.

### Daily token budgets (`dailyTokenBudget` & `persistence.path`)

`dailyTokenBudget` caps daily token consumption (`inputTokens + outputTokens`) per `sourceId` or `tier` (for example, `{ "deepseek-official": 500000, "paid": 1000000 }`).

- `budgetAction: 'block'` (default) treats any candidate whose `sourceId` or `tier` has reached its daily limit as blocked, falling forward to other eligible sources.
- `budgetAction: 'warn'` logs a warning when a limit is exceeded while still allowing the candidate.
- `budgetTimezone` controls when the `YYYY-MM-DD` counter resets (e.g. `'Asia/Shanghai'`).
- `persistence.path` appends token usage records to a JSONL file and hydrates today's totals on startup so budgets survive restarts.

## What happens on a failure

- **Stable errors** (`QUOTA`, auth/credential failures, HTTP 401/403) advance immediately to the next healthy automatic candidate and ask DSH to retry the same turn.
- The known upstream provider-routing exhaustion (`INVALID_REQUEST` with `No allowed providers are available for the selected model`) is treated as a stable route failure, so a gateway-side provider constraint can fall forward without opening a cooldown. Other `INVALID_REQUEST` failures remain unchanged.
- **Transient errors** (rate limiting, timeout, transport, HTTP 429/5xx) first use DSH's normal retry behavior. At the configured threshold, the current source-route enters cooldown and the profile advances. If the upstream failure provides a `Retry-After` header / `retryAfterMs` hint, that duration overrides `cooldownMs` and is clamped to `[5_000, 600_000]` ms (5s–10m).
- **Vertical capability escalation** (`escalateTo`, `escalateAfterFailures`, `escalateKeywords`): If a profile defines `escalateTo`, it can escalate to a higher-capability profile immediately on matching `escalateKeywords`, after `escalateAfterFailures` turn failures (default `2`), or when its candidate chain is exhausted.
- Candidates only move forward. If no automatic candidate remains (and no escalation target is available), the original DSH failure remains intact.

## Runtime diagnostics (`quota_router_status`)

Call the read-only `quota_router_status` tool to inspect live router state. In v2.0.0, the response includes:

```json
{
  "ledger": [],
  "cooldowns": [],
  "activePeakSources": [
    {
      "sourceId": "deepseek-official",
      "provider": "deepseek",
      "action": "deprioritize",
      "inPeak": true
    }
  ],
  "stickyRoutes": 3,
  "budget": {
    "day": "2026-04-12",
    "timezone": "Asia/Shanghai",
    "action": "block",
    "bySource": { "deepseek-official": 124500 },
    "byTier": { "paid": 124500 },
    "limits": { "deepseek-official": 500000 }
  }
}
```

- `activePeakSources`: All sources with a configured `schedule`, showing their `action` and whether `inPeak` is currently `true`.
- `stickyRoutes`: Number of active `(sessionId, profileId)` cache-affinity pins currently held in memory.
- `budget`: Current-day token usage (`bySource`, `byTier`), active `limits`, `timezone`, and `action`.
- Route receipts and projections also record the `escalated` receipt type when vertical capability escalation occurs, aggregated in `summary.escalations`.

See [provider-pool-cookbook.md](./provider-pool-cookbook.md) for practical multi-pool recipes and [strategy.md](./strategy.md) for recommended source chains and task decomposition patterns.
