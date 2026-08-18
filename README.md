# dsh-quota-router

A policy-only multi-source model router for DeepSeek Harness.

It routes a user message to a named task profile, then selects the first healthy, auto-eligible source on that profile's candidate chain. The chain is built from a **global source priority list** (`sources`) combined with a **per-task model mapping** (`profiles[].modelBySource`) — two orthogonal dimensions. This is designed for a "cost-source 薅羊毛" workflow across mixed **free / subscription / unlimited / low-price / manual emergency** model sources.

## Why it exists

A normal `keyword → target + fallback` Router cannot reliably express:

```text
coding:      opencode-go/mimo-v2.5 → token-share/gpt-5.6-luna
hard coding: opencode-go/mimo-v2.5 → token-share/gpt-5.6-terra
```

Both rules have the same primary route, so a fallback inferred only from the current session header loses the original task identity. quota-router retains profile + candidate identity per agent and moves along that exact chain.

## Safety model

- Only DSH-native registered providers/models are used; no adapters or credentials are owned here.
- Candidate order is the only priority. `sourceTier` is explanatory metadata, never a hidden reorder rule.
- `manual` and `emergency` candidates are never selected automatically.
- Stable quota/auth failures advance immediately; transient failures respect normal retries until a configurable threshold opens a cooldown.
- If all candidates are exhausted, the original failure path remains intact.

See [`REQUIREMENTS.md`](./REQUIREMENTS.md) for the v0.1 scope, decision table and acceptance criteria.

## Development

```bash
pnpm install
pnpm test
pnpm run check
pnpm run build
```

This is currently a source project, not a published package.
