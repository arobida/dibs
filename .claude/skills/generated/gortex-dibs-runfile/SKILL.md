---
name: gortex-dibs-runfile
description: "Work in the dibs · runFile area — 26 symbols across 5 files (63% cohesion)"
---

# dibs · runFile

26 symbols | 5 files | 63% cohesion

## When to Use

Use this skill when working on files in:
- `packages/dibs/src/core/tasks.ts`
- `packages/dibs/test/scope.test.ts`
- `packages/dibs/test/sync-concurrent.test.ts`
- `packages/dibs/test/sync-skipped.test.ts`
- `packages/dibs/test/sync.test.ts`

## Key Files

| File | Symbols |
|------|---------|
| `packages/dibs/src/core/tasks.ts` | read, value, ids, full, waitTasks, ... |
| `packages/dibs/test/scope.test.ts` | count, f |
| `packages/dibs/test/sync-concurrent.test.ts` | desc |
| `packages/dibs/test/sync-skipped.test.ts` | file, list |
| `packages/dibs/test/sync.test.ts` | ready, mk, n, mk, o, ... |

## Connected Communities

- **dibs/test +2 dirs** (3 cross-edges)
- **src/core +2 dirs · parseTodo** (2 cross-edges)
- **dibs/test +5 dirs** (2 cross-edges)
- **. +2 dirs · taskPanel** (1 cross-edges)
- **dibs · withLock** (1 cross-edges)
- **. +1 dirs · waitFor** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-24")
explore(operation:"context", task:"understand dibs · runFile", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
