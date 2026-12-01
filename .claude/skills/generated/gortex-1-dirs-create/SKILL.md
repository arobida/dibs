---
name: gortex-1-dirs-create
description: "Work in the . +1 dirs · create area — 26 symbols across 2 files (68% cohesion)"
---

# . +1 dirs · create

26 symbols | 2 files | 68% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/core/adapters/things/index.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | every |
| `packages/dibs/src/core/adapters/things/index.ts` | data, missing, todo, auth, list, ... |

## Entry Points

- `packages/dibs/src/core/adapters/things/index.ts::create@60`
- `packages/dibs/src/core/adapters/things/index.ts::update@75`

## Connected Communities

- **dibs/test +5 dirs** (8 cross-edges)
- **src/core +2 dirs · addLink** (3 cross-edges)
- **dibs/test +2 dirs** (3 cross-edges)
- **dibs · initConnection** (2 cross-edges)
- **src/core +1 dirs** (1 cross-edges)
- **dibs · initAgent** (1 cross-edges)
- **src/core +2 dirs · parseTodo** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-11")
explore(operation:"context", task:"understand . +1 dirs · create", format:"gcx")
relations(operation:"usages", target:{symbol:"packages/dibs/src/core/adapters/things/index.ts::create@60"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
