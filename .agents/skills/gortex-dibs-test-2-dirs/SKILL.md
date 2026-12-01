---
name: gortex-dibs-test-2-dirs
description: "Work in the dibs/test +2 dirs area — 129 symbols across 12 files (70% cohesion)"
---

# dibs/test +2 dirs

129 symbols | 12 files | 70% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/core/store.ts`
- `packages/dibs/src/core/tasks.ts`
- `packages/dibs/src/core/tools.ts`
- `packages/dibs/test/agent-verification.test.ts`
- `packages/dibs/test/cli-claims.test.ts`
- `packages/dibs/test/demo.test.ts`
- `packages/dibs/test/layers.test.ts`
- `packages/dibs/test/misc.test.ts`
- `packages/dibs/test/release.test.ts`
- `packages/dibs/test/scope.test.ts`
- `packages/dibs/test/sync-busy.test.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | stringify, some, pop, endsWith, find, ... |
| `packages/dibs/src/core/store.ts` | id, file, findTask, items |
| `packages/dibs/src/core/tasks.ts` | desc, x, owner, qs, forced, ... |
| `packages/dibs/src/core/tools.ts` | out, filters, q, what, params, ... |
| `packages/dibs/test/agent-verification.test.ts` | put, path, text |
| `packages/dibs/test/cli-claims.test.ts` | dir, taskFile |
| `packages/dibs/test/demo.test.ts` | t, id |
| `packages/dibs/test/layers.test.ts` | dir, ts, dir, p |
| `packages/dibs/test/misc.test.ts` | path, r, writeFileSync, rest |
| `packages/dibs/test/release.test.ts` | git, d, args, dir, git, ... |
| `packages/dibs/test/scope.test.ts` | ctx, home, prev, mk, cwd, ... |
| `packages/dibs/test/sync-busy.test.ts` | adapter.create, base, calls, calls, adapter, ... |

## Entry Points

- `packages/dibs/src/core/tasks.ts::mutate`

## Connected Communities

- **dibs/test +5 dirs** (24 cross-edges)
- **src/core +2 dirs · addLink** (7 cross-edges)
- **src/core +2 dirs · parseTodo** (7 cross-edges)
- **dibs/test +3 dirs** (4 cross-edges)
- **src/core +1 dirs** (3 cross-edges)
- **dibs · toolArgs** (2 cross-edges)
- **src/core +4 dirs** (2 cross-edges)
- **. +3 dirs** (1 cross-edges)
- **. +2 dirs · setup** (1 cross-edges)
- **dibs · runFile** (1 cross-edges)
- **src/core · tryAcquire** (1 cross-edges)
- **. +1 dirs · create** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-23")
explore(operation:"context", task:"understand dibs/test +2 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"packages/dibs/src/core/tasks.ts::mutate"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
