---
name: gortex-dibs-initconnection
description: "Work in the dibs · initConnection area — 25 symbols across 5 files (85% cohesion)"
---

# dibs · initConnection

25 symbols | 5 files | 85% cohesion

## When to Use

Use this skill when working on files in:
- `packages/dibs/src/cli/index.ts`
- `packages/dibs/src/core/adapters/sync-all.ts`
- `packages/dibs/src/core/adapters/things/index.ts`
- `packages/dibs/src/core/init-connection.ts`
- `packages/dibs/test/init-connection.test.ts`

## Key Files

| File | Symbols |
|------|---------|
| `packages/dibs/src/cli/index.ts` | connection.trusted |
| `packages/dibs/src/core/adapters/sync-all.ts` | things |
| `packages/dibs/src/core/adapters/things/index.ts` | ctx, thingsAdapter, open, project, read |
| `packages/dibs/src/core/init-connection.ts` | ctx, s, pending, pending, ConnectionResult, ... |
| `packages/dibs/test/init-connection.test.ts` | result.confirm, enabled, confirm, promptToken |

## Connected Communities

- **src/core +5 dirs** (3 cross-edges)
- **src/core +3 dirs** (1 cross-edges)
- **dibs/test +4 dirs** (1 cross-edges)
- **. +1 dirs · create** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-17")
explore(operation:"context", task:"understand dibs · initConnection", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
