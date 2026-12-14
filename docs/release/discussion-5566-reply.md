Hi @MajidAsghariTabrizi — thanks for sharing `free-best-router`!

`@liyuk/dsh-quota-router` (v2.0.0) is intentionally designed as a **Policy Layer** above DSH-native **Provider Pools** like `free-best-router`. Rather than managing upstream keys or scraping free endpoints itself, `dsh-quota-router` handles task-profile matching, global source priority, peak-hour avoidance (`cn-deepseek-peak`), session prompt-cache affinity (`sessionCacheAffinity`), and daily token budget caps (`dailyTokenBudget`).

To interoperate cleanly with `dsh-quota-router` (so `free-best-router` can plug directly into a `sources[]` chain as `tier: free` or `tier: unlimited`), here is the minimal contract on the DSH provider side:

1. **Standard DSH Provider & Model Registration**
   - Register `free-best-router` as a standard DSH LLM provider with one or more selectable model IDs (e.g., `auto` or explicit free model IDs) so DSH's native catalog validation succeeds.

2. **Standard Failure & Rate-Limit Signals**
   - **`RATE_LIMIT` / HTTP `429`** (optionally with a `Retry-After` header): treated as a transient failure; `dsh-quota-router` respects DSH retries up to `transientFailureThreshold`, then opens a bounded cooldown and falls forward to the next source.
   - **`QUOTA` / `INVALID_CREDENTIAL` / HTTP `401` or `403`**: treated as a stable failure; `dsh-quota-router` advances immediately on the same turn without wasting retries.
   - *(Optional)* If the upstream pool exhausts all its internal free providers for a request, returning a clear `RATE_LIMIT` (429) or `QUOTA` error ensures `dsh-quota-router` cleanly falls forward to the user's `subscription` or `paid` fallback source.

3. **Optional Selected-Model Metadata**
   - Returning an `x-dsh-selected-model` response header (or standard response `model` field) lets DSH and `quota_router_status` surface which concrete upstream model served the turn when using a virtual model ID like `auto`.

### Example `dsh-quota-router` config with `free-best-router`

```yaml
quota-router:
  enabled: true
  sessionCacheAffinity: true
  sources:
    - id: free-pool
      provider: free-best-router
      tier: free
      priority: 1
      autoEligible: true
    - id: deepseek-official
      provider: deepseek
      tier: paid
      priority: 2
      autoEligible: true
      schedule:
        preset: cn-deepseek-peak
        action: deprioritize
  profiles:
    - id: coding
      keywords: ["fix", "bug", "code", "refactor"]
      modelBySource:
        free-pool: auto
        deepseek-official: deepseek-chat
```

Full cookbook: `docs/provider-pool-cookbook.md` in `Liyuk/dsh-quota-router`. Happy to align on any edge cases!
