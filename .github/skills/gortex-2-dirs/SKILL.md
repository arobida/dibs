---
name: gortex-2-dirs
description: "Work in the . +2 dirs area — 76 symbols across 3 files (83% cohesion)"
---

# . +2 dirs

76 symbols | 3 files | 83% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `plugins/pi/index.ts`
- `scripts/bump.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | match, then, catch |
| `plugins/pi/index.ts` | full, signal, conn, exec, watchStore, ... |
| `scripts/bump.ts` | dev, current, next, pat, maj, ... |

## Entry Points

- `plugins/pi/index.ts::handler@139`

## Connected Communities

- **dibs/test +4 dirs** (7 cross-edges)
- **. +3 dirs** (2 cross-edges)
- **src/core +3 dirs** (2 cross-edges)
- **src/core +1 dirs** (1 cross-edges)
- **. +1 dirs · taskPanel** (1 cross-edges)
- **dibs/test +3 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-107")
explore(operation:"context", task:"understand . +2 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"plugins/pi/index.ts::handler@139"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
