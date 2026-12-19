# Provider Pool Cookbook

`@liyuk/dsh-quota-router` is designed as a **Policy Layer** that sits cleanly above DSH-native **Provider Pool** plugins and official API providers.

## Architecture: Policy Layer vs. Provider Pool Layer

| Layer | Responsibility | Examples |
| --- | --- | --- |
| **Policy Layer** | Task profile matching, global source priority, peak-hour avoidance, session cache affinity, daily token budgets, bounded failover | `@liyuk/dsh-quota-router` |
| **Provider Pool Layer** | Upstream credentials/OAuth, free-model discovery, account/key rotation, exposing a standard DSH provider | `dsh-connect-qoder`, `free-best-router`, `dsh-opencode-quota-router`, official `deepseek` |

Because `dsh-quota-router` only references DSH-registered `provider` and `model` IDs, any provider pool plugin that registers a standard DSH LLM provider works out of the box.

## Recipe: Multi-Pool + Official DeepSeek with Peak-Hour Avoidance & Budget Caps

A common setup combines:
1. **`free-best-router`** (`tier: free`, `priority: 1`) — Zero-cost community/free model pool for general tasks and fast coding.
2. **`dsh-connect-qoder`** (`tier: subscription`, `priority: 2`) — Fixed-cost coding subscription pool.
3. **`dsh-opencode-quota-router`** (`tier: quota`, `priority: 3`) — Shared quota pool for overflow.
4. **Official `deepseek`** (`tier: paid`, `priority: 4`) — High-reliability metered API with:
   - `schedule.preset: cn-deepseek-peak` (`action: deprioritize`) to avoid CN weekday peak hours (`09:00–12:00` and `14:00–18:00 Asia/Shanghai`), while still allowing it off-peak or as a fallback.
   - `dailyTokenBudget` cap (`500000` tokens/day on `deepseek-official`) with `budgetTimezone: Asia/Shanghai` and JSONL persistence.
5. **Prompt cache affinity** (`sessionCacheAffinity: true`) — Keeps a session pinned to the same healthy source across turns so KV/prompt caches stay warm, while allowing `quick` / one-off profiles to opt out (`sticky: false`). For `free-best-router` sources, `sticky` profiles also automatically forward `x-free-router-session` (configurable via `sources[].sessionPinHeader`, or `""` to opt out) on primary LLM requests so upstream router pools can maintain session affinity.

### Copy-Pasteable YAML Configuration

```yaml
quota-router:
  enabled: true
  transientFailureThreshold: 2
  cooldownMs: 60000
  allowPaidFallback: true
  sessionCacheAffinity: true

  dailyTokenBudget:
    deepseek-official: 500000
    paid: 1000000
  budgetAction: block
  budgetTimezone: Asia/Shanghai
  persistence:
    path: ~/.dsh/quota-router-budget.jsonl

  sources:
    - id: free-pool
      provider: free-best-router
      name: Free Best Router
      tier: free
      priority: 1
      autoEligible: true

    - id: qoder-sub
      provider: dsh-connect-qoder
      name: Qoder Subscription
      tier: subscription
      priority: 2
      autoEligible: true

    - id: opencode-pool
      provider: dsh-opencode-quota-router
      name: OpenCode Quota Pool
      tier: quota
      priority: 3
      autoEligible: true

    - id: deepseek-official
      provider: deepseek
      name: DeepSeek Official
      tier: paid
      priority: 4
      autoEligible: true
      schedule:
        preset: cn-deepseek-peak
        action: deprioritize
        holidays:
          - "2026-10-01"
          - "2026-10-02"

  profiles:
    - id: coding
      keywords: ["写代码", "修复", "bug", "fix", "code", "refactor"]
      modelBySource:
        free-pool: auto
        qoder-sub: qoder-coder
        opencode-pool: mimo-v2.5
        deepseek-official: deepseek-chat

    - id: reasoning
      keywords: ["架构", "深度思考", "死锁", "architecture", "reasoning"]
      reasoningEffort: high
      modelBySource:
        qoder-sub: qoder-reasoner
        opencode-pool: { model: deepseek-r1, reasoningEffort: high }
        deepseek-official: deepseek-reasoner

    - id: quick
      keywords: ["总结", "翻译", "summarize", "translate"]
      sticky: false
      modelBySource:
        free-pool: auto
        deepseek-official: deepseek-chat
```

### Copy-Pasteable JSON Configuration

```json
{
  "quota-router": {
    "enabled": true,
    "transientFailureThreshold": 2,
    "cooldownMs": 60000,
    "allowPaidFallback": true,
    "sessionCacheAffinity": true,
    "dailyTokenBudget": {
      "deepseek-official": 500000,
      "paid": 1000000
    },
    "budgetAction": "block",
    "budgetTimezone": "Asia/Shanghai",
    "persistence": {
      "path": "~/.dsh/quota-router-budget.jsonl"
    },
    "sources": [
      {
        "id": "free-pool",
        "provider": "free-best-router",
        "name": "Free Best Router",
        "tier": "free",
        "priority": 1,
        "autoEligible": true
      },
      {
        "id": "qoder-sub",
        "provider": "dsh-connect-qoder",
        "name": "Qoder Subscription",
        "tier": "subscription",
        "priority": 2,
        "autoEligible": true
      },
      {
        "id": "opencode-pool",
        "provider": "dsh-opencode-quota-router",
        "name": "OpenCode Quota Pool",
        "tier": "quota",
        "priority": 3,
        "autoEligible": true
      },
      {
        "id": "deepseek-official",
        "provider": "deepseek",
        "name": "DeepSeek Official",
        "tier": "paid",
        "priority": 4,
        "autoEligible": true,
        "schedule": {
          "preset": "cn-deepseek-peak",
          "action": "deprioritize",
          "holidays": ["2026-10-01", "2026-10-02"]
        }
      }
    ],
    "profiles": [
      {
        "id": "coding",
        "keywords": ["写代码", "修复", "bug", "fix", "code", "refactor"],
        "modelBySource": {
          "free-pool": "auto",
          "qoder-sub": "qoder-coder",
          "opencode-pool": "mimo-v2.5",
          "deepseek-official": "deepseek-chat"
        }
      },
      {
        "id": "reasoning",
        "keywords": ["架构", "深度思考", "死锁", "architecture", "reasoning"],
        "reasoningEffort": "high",
        "modelBySource": {
          "qoder-sub": "qoder-reasoner",
          "opencode-pool": { "model": "deepseek-r1", "reasoningEffort": "high" },
          "deepseek-official": "deepseek-reasoner"
        }
      },
      {
        "id": "quick",
        "keywords": ["总结", "翻译", "summarize", "translate"],
        "sticky": false,
        "modelBySource": {
          "free-pool": "auto",
          "deepseek-official": "deepseek-chat"
        }
      }
    ]
  }
}
```

> **Note:** Replace model IDs (`auto`, `qoder-coder`, `mimo-v2.5`, etc.) with the exact model IDs registered by your installed provider pools in **DSH Models**. You can also invoke the bundled `configure-quota-router` skill in DSH to auto-discover your active providers and models.

### Session affinity through `free-best-router` (header contract)

`sessionCacheAffinity` pins a DSH session to the **source**. Behind the `free-best-router` source the concrete model is chosen per request, so the pin only reaches the upstream prompt/KV cache if the router is told which session is asking — that is what the forwarded `x-free-router-session` header does. Contract as shipped in [`free-best-router`](https://github.com/MajidAsghariTabrizi/free-best-router/pull/5) (opt-in; requests without the header behave exactly as before):

- **Pin only after a successful completion.** The session is pinned to the concrete `provider/model` that last served it; a failover success re-pins to the new model.
- **Honoured only while eligible.** A pin is used only if its model passes the same free-only / provider-health / cooldown filter as every other candidate; otherwise the request falls through to normal ranking.
- **No exploration.** Requests carrying the header never take the router's exploration pick, from the first turn on.
- **Bounded and process-local.** LRU of 10,000 sessions, 30-minute idle TTL, never persisted, identifiers never logged.

| Pinned attempt fails with | Router behaviour |
|---|---|
| `5xx` / timeout | one retry on the pinned model, then normal ranking and re-pin on success |
| `429` | no retry — immediate fall-through to the next eligible candidate |
| other (transport, `4xx`, `404`) | normal classification, cooldown and bounded fallback |

Response headers let the policy layer observe what happened: `x-free-router-pinned: true|false` (whether the **final** attempt was served by the pin), `x-free-router-model` (the concrete model used — compare it across turns to detect a moved pin), `x-free-router-explored` (always `false` for header-carrying requests).

Quick check against a running router:

```bash
curl -sD - -o /dev/null http://127.0.0.1:4098/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -H 'x-free-router-session: my-session-1' \
  -d '{"model":"free-best","messages":[{"role":"user","content":"ping"}],"max_tokens":4}' \
  | grep -i '^x-free-router-\(model\|pinned\)'   # first call: pinned=false; second call: pinned=true, same model
```

## Recipe: Vertical Capability Escalation (`coding` → `hard-coding`)

When a standard `coding` profile hits repeated failures or encounters a high-complexity keyword, you can escalate vertically to a stronger `hard-coding` profile and enable `notifyOnSwitch: true` to surface route switches:

```yaml
quota-router:
  enabled: true
  notifyOnSwitch: true
  # ...sources...
  profiles:
    - id: coding
      keywords: ["写代码", "修复", "bug", "fix", "code"]
      escalateTo: hard-coding
      escalateAfterFailures: 2
      escalateKeywords: ["deep-debug"]
      modelBySource:
        free-pool: auto
        qoder-sub: qoder-coder

    - id: hard-coding
      keywords: ["deep-debug", "复杂重构"]
      reasoningEffort: high
      modelBySource:
        qoder-sub: qoder-reasoner
        deepseek-official: deepseek-reasoner
```

## Verifying Runtime Behavior

Run `quota_router_status` in DSH to confirm:
- `activePeakSources`: shows `inPeak: true` during `09:00–12:00` and `14:00–18:00 Asia/Shanghai` on workdays.
- `stickyRoutes`: increments as sessions pin to their healthy routes.
- `budget`: tracks `bySource` and `byTier` token usage against your daily limits.
