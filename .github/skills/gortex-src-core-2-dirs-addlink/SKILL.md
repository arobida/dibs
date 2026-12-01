---
name: gortex-src-core-2-dirs-addlink
description: "Work in the src/core +2 dirs · addLink area — 31 symbols across 5 files (50% cohesion)"
---

# src/core +2 dirs · addLink

31 symbols | 5 files | 50% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/core/identity.ts`
- `packages/dibs/src/core/store.ts`
- `packages/dibs/src/core/tasks.ts`
- `scripts/release.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | findIndex, trim, replace, splice |
| `packages/dibs/src/core/identity.ts` | cache, cmd, args, ctx, cached, ... |
| `packages/dibs/src/core/store.ts` | addLink, t, item, level, stripJsonc, ... |
| `packages/dibs/src/core/tasks.ts` | session, c |
| `scripts/release.ts` | tries, name, npmLive, meta, i, ... |

## Connected Communities

- **src/core +4 dirs** (4 cross-edges)
- **src/core +2 dirs · parseTodo** (1 cross-edges)
- **dibs/test +3 dirs** (1 cross-edges)
- **dibs/test +2 dirs** (1 cross-edges)
- **dibs · withLock** (1 cross-edges)
- **dibs · initAgent** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-19")
explore(operation:"context", task:"understand src/core +2 dirs · addLink", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
