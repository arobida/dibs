---
name: gortex-1-dirs-taskpanel
description: "Work in the . +1 dirs · taskPanel area — 30 symbols across 2 files (86% cohesion)"
---

# . +1 dirs · taskPanel

30 symbols | 2 files | 86% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `plugins/pi/index.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | clear, resolve |
| `plugins/pi/index.ts` | tasks, Blockers, collapsed, shown, watchers, ... |

## Entry Points

- `plugins/pi/index.ts::taskPanel`

## Connected Communities

- **. +2 dirs** (5 cross-edges)
- **src/core +3 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-111")
explore(operation:"context", task:"understand . +1 dirs · taskPanel", format:"gcx")
relations(operation:"usages", target:{symbol:"plugins/pi/index.ts::taskPanel"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
