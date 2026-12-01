---
name: gortex-2-dirs-taskpanel
description: "Work in the . +2 dirs · taskPanel area — 88 symbols across 3 files (88% cohesion)"
---

# . +2 dirs · taskPanel

88 symbols | 3 files | 88% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/core/panel.ts`
- `plugins/pi/index.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | resolve, clear, catch, then |
| `packages/dibs/src/core/panel.ts` | View |
| `plugins/pi/index.ts` | description, refresh, error, e, Blockers, ... |

## Entry Points

- `plugins/pi/index.ts::taskPanel`
- `plugins/pi/index.ts::handler@143`

## Connected Communities

- **dibs/test +5 dirs** (3 cross-edges)
- **src/core +2 dirs · addLink** (3 cross-edges)
- **. +3 dirs** (2 cross-edges)
- **src/core +2 dirs · parseTodo** (2 cross-edges)
- **dibs/test +2 dirs** (1 cross-edges)
- **src/core +1 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-116")
explore(operation:"context", task:"understand . +2 dirs · taskPanel", format:"gcx")
relations(operation:"usages", target:{symbol:"plugins/pi/index.ts::taskPanel"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
