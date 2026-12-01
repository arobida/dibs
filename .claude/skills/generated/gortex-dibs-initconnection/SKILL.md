---
name: gortex-dibs-initconnection
description: "Work in the dibs · initConnection area — 33 symbols across 5 files (84% cohesion)"
---

# dibs · initConnection

33 symbols | 5 files | 84% cohesion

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
| `packages/dibs/src/core/adapters/things/index.ts` | tokenFile, open, v, saveThingsToken, thingsAdapter, ... |
| `packages/dibs/src/core/init-connection.ts` | s, credential, answer, credential, initConnection, ... |
| `packages/dibs/test/init-connection.test.ts` | confirm, result.confirm, promptToken, enabled |

## Connected Communities

- **src/core +4 dirs** (4 cross-edges)
- **src/core +2 dirs · parseTodo** (1 cross-edges)
- **src/core +2 dirs · addLink** (1 cross-edges)
- **dibs/test +2 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-18")
explore(operation:"context", task:"understand dibs · initConnection", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
