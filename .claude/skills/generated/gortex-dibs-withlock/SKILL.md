---
name: gortex-dibs-withlock
description: "Work in the dibs · withLock area — 36 symbols across 8 files (70% cohesion)"
---

# dibs · withLock

36 symbols | 8 files | 70% cohesion

## When to Use

Use this skill when working on files in:
- `packages/dibs/src/core/tasks.ts`
- `packages/dibs/src/core/util.ts`
- `packages/dibs/test/lock.test.ts`
- `packages/dibs/test/misc.test.ts`
- `packages/dibs/test/scope.test.ts`
- `packages/dibs/test/sync-concurrent.test.ts`
- `packages/dibs/test/sync-skipped.test.ts`
- `packages/dibs/test/sync.test.ts`

## Key Files

| File | Symbols |
|------|---------|
| `packages/dibs/src/core/tasks.ts` | file, action, args, value, runFile |
| `packages/dibs/src/core/util.ts` | takeover, isAlive, mine, error, lock, ... |
| `packages/dibs/test/lock.test.ts` | run |
| `packages/dibs/test/misc.test.ts` | n, run |
| `packages/dibs/test/scope.test.ts` | count, f |
| `packages/dibs/test/sync-concurrent.test.ts` | desc |
| `packages/dibs/test/sync-skipped.test.ts` | file, list |
| `packages/dibs/test/sync.test.ts` | mk, n, mk, o, n, ... |

## Connected Communities

- **src/core +3 dirs** (2 cross-edges)
- **dibs/test +4 dirs** (2 cross-edges)
- **. +2 dirs** (2 cross-edges)
- **dibs/test +3 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-23")
explore(operation:"context", task:"understand dibs · withLock", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
