---
name: gortex-dibs-test-4-dirs
description: "Work in the dibs/test +4 dirs area — 149 symbols across 17 files (75% cohesion)"
---

# dibs/test +4 dirs

149 symbols | 17 files | 75% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/core/adapters/sync-all.ts`
- `packages/dibs/src/core/adapters/sync.ts`
- `packages/dibs/src/core/doctor.ts`
- `packages/dibs/src/core/identity.ts`
- `packages/dibs/src/core/imports/dex.ts`
- `packages/dibs/src/core/panel.ts`
- `packages/dibs/src/core/store.ts`
- `packages/dibs/src/core/todo.ts`
- `packages/dibs/test/attribution.test.ts`
- `packages/dibs/test/extension.test.ts`
- `packages/dibs/test/quick-fixes.test.ts`
- `packages/dibs/test/scope.test.ts`
- `packages/dibs/test/sync-busy.test.ts`
- `packages/dibs/test/sync-concurrent.test.ts`
- `packages/dibs/test/sync-skipped.test.ts`
- `packages/dibs/test/sync.test.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | delete, set, map, keys, sort, ... |
| `packages/dibs/src/core/adapters/sync-all.ts` | syncAll, file, error, r, s, ... |
| `packages/dibs/src/core/adapters/sync.ts` | t, r, file, put, depth, ... |
| `packages/dibs/src/core/doctor.ts` | doctorText, report |
| `packages/dibs/src/core/identity.ts` | cache, ghUser, cached, ctx, user, ... |
| `packages/dibs/src/core/imports/dex.ts` | records, base, file, imported, tasks, ... |
| `packages/dibs/src/core/panel.ts` | max, depth, current, shown, tasks, ... |
| `packages/dibs/src/core/store.ts` | src, filter |
| `packages/dibs/src/core/todo.ts` | line, head, back, record, toTask, ... |
| `packages/dibs/test/attribution.test.ts` | fake, t, adapter.create, id, fake, ... |
| `packages/dibs/test/extension.test.ts` | id, adapter.create, t |
| `packages/dibs/test/quick-fixes.test.ts` | t, adapter.create, adapter.list, id |
| `packages/dibs/test/scope.test.ts` | adapter.create, adapter.list, t, id |
| `packages/dibs/test/sync-busy.test.ts` | dex, dex |
| `packages/dibs/test/sync-concurrent.test.ts` | p, id, adapter.create, adapter.update, adapter.list, ... |
| `packages/dibs/test/sync-skipped.test.ts` | id, t, adapter.create |
| `packages/dibs/test/sync.test.ts` | get, t, id, adapter.create, adapter.list, ... |

## Entry Points

- `packages/dibs/test/extension.test.ts::adapter.create@276`

## Connected Communities

- **src/core +3 dirs** (12 cross-edges)
- **dibs · withLock** (6 cross-edges)
- **src/core +5 dirs** (5 cross-edges)
- **dibs/test +3 dirs** (3 cross-edges)
- **src/core +1 dirs** (3 cross-edges)
- **src/core +2 dirs** (2 cross-edges)
- **dibs/test +1 dirs** (2 cross-edges)
- **. +2 dirs** (1 cross-edges)
- **. +3 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-10")
explore(operation:"context", task:"understand dibs/test +4 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"packages/dibs/test/extension.test.ts::adapter.create@276"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
