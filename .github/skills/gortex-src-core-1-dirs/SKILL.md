---
name: gortex-src-core-1-dirs
description: "Work in the src/core +1 dirs area — 52 symbols across 4 files (75% cohesion)"
---

# src/core +1 dirs

52 symbols | 4 files | 75% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/core/agent-verification.ts`
- `packages/dibs/src/core/init-agent.ts`
- `packages/dibs/src/core/store.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | isArray |
| `packages/dibs/src/core/agent-verification.ts` | path, rest, error, entry, config, ... |
| `packages/dibs/src/core/init-agent.ts` | object, value |
| `packages/dibs/src/core/store.ts` | error, config, text, path, parseJsonc |

## Connected Communities

- **src/core +2 dirs · parseTodo** (4 cross-edges)
- **src/core +2 dirs · addLink** (3 cross-edges)
- **dibs/test +3 dirs** (2 cross-edges)
- **dibs/test +2 dirs** (2 cross-edges)
- **src/core +4 dirs** (2 cross-edges)
- **dibs/test +5 dirs** (1 cross-edges)
- **dibs · initAgent** (1 cross-edges)
- **. +3 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-12")
explore(operation:"context", task:"understand src/core +1 dirs", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
