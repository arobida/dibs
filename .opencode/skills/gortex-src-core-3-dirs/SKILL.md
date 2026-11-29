---
name: gortex-src-core-3-dirs
description: "Work in the src/core +3 dirs area — 103 symbols across 7 files (68% cohesion)"
---

# src/core +3 dirs

103 symbols | 7 files | 68% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/core/store.ts`
- `packages/dibs/src/core/tasks.ts`
- `packages/dibs/src/core/todo.ts`
- `packages/dibs/src/core/util.ts`
- `plugins/pi/index.ts`
- `scripts/release.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | indexOf, findIndex, stringify, split, pop, ... |
| `packages/dibs/src/core/store.ts` | helloWorld |
| `packages/dibs/src/core/tasks.ts` | file, hits, skipped, today, options, ... |
| `packages/dibs/src/core/todo.ts` | created, line, body, meta, done, ... |
| `packages/dibs/src/core/util.ts` | home, path |
| `plugins/pi/index.ts` | handler |
| `scripts/release.ts` | npmLive, version, i, meta, name, ... |

## Entry Points

- `packages/dibs/src/core/tasks.ts::mutate`

## Connected Communities

- **dibs/test +4 dirs** (28 cross-edges)
- **src/core +5 dirs** (6 cross-edges)
- **. +3 dirs** (4 cross-edges)
- **dibs/test +3 dirs** (3 cross-edges)
- **src/core +2 dirs** (3 cross-edges)
- **. +2 dirs** (3 cross-edges)
- **src/core +1 dirs** (2 cross-edges)
- **dibs/src · toolArgs** (1 cross-edges)
- **. +1 dirs · create** (1 cross-edges)
- **dibs · withLock** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-22")
explore(operation:"context", task:"understand src/core +3 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"packages/dibs/src/core/tasks.ts::mutate"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
