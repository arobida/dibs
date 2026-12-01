---
name: gortex-dibs-test-5-dirs
description: "Work in the dibs/test +5 dirs area — 144 symbols across 18 files (75% cohesion)"
---

# dibs/test +5 dirs

144 symbols | 18 files | 75% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/core/adapters/sync-all.ts`
- `packages/dibs/src/core/adapters/sync.ts`
- `packages/dibs/src/core/demo.ts`
- `packages/dibs/src/core/doctor.ts`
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
- `scripts/bump.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | set, delete, map, entries, keys, ... |
| `packages/dibs/src/core/adapters/sync-all.ts` | make, syncAll, name, out, h, ... |
| `packages/dibs/src/core/adapters/sync.ts` | depth, t, e, base, r, ... |
| `packages/dibs/src/core/demo.ts` | p, r, demoText |
| `packages/dibs/src/core/doctor.ts` | report, doctorText |
| `packages/dibs/src/core/imports/dex.ts` | id, file, ref, active, task, ... |
| `packages/dibs/src/core/panel.ts` | label, mine, view, done, Row, ... |
| `packages/dibs/src/core/store.ts` | src, filter |
| `packages/dibs/src/core/todo.ts` | Task, record, tags, task, back, ... |
| `packages/dibs/test/attribution.test.ts` | t, fake, id, adapter.list, adapter.create, ... |
| `packages/dibs/test/extension.test.ts` | id, t, adapter.create |
| `packages/dibs/test/quick-fixes.test.ts` | id, adapter.create, t |
| `packages/dibs/test/scope.test.ts` | adapter.create, adapter.list, t, id |
| `packages/dibs/test/sync-busy.test.ts` | dex, dex |
| `packages/dibs/test/sync-concurrent.test.ts` | t, adapter.create, t, id, adapter.list, ... |
| `packages/dibs/test/sync-skipped.test.ts` | adapter.create, id, t |
| `packages/dibs/test/sync.test.ts` | id, adapter.create, t, adapter.list |
| `scripts/bump.ts` | maj, pat, next, inc, current, ... |

## Entry Points

- `packages/dibs/test/extension.test.ts::adapter.create@277`

## Connected Communities

- **dibs/test +2 dirs** (10 cross-edges)
- **src/core +2 dirs · addLink** (6 cross-edges)
- **dibs · runFile** (3 cross-edges)
- **src/core +1 dirs** (3 cross-edges)
- **dibs/test +3 dirs** (3 cross-edges)
- **. +3 dirs** (2 cross-edges)
- **dibs · withLock** (2 cross-edges)
- **src/core +2 dirs · parseTodo** (2 cross-edges)
- **dibs/test +1 dirs** (1 cross-edges)
- **. +2 dirs · taskPanel** (1 cross-edges)
- **src/core +4 dirs** (1 cross-edges)
- **. +2 dirs · setup** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-10")
explore(operation:"context", task:"understand dibs/test +5 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"packages/dibs/test/extension.test.ts::adapter.create@277"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
