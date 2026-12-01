---
name: gortex-dibs-test-3-dirs
description: "Work in the dibs/test +3 dirs area — 44 symbols across 6 files (74% cohesion)"
---

# dibs/test +3 dirs

44 symbols | 6 files | 74% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/core/doctor.ts`
- `packages/dibs/test/dex-init.test.ts`
- `packages/dibs/test/extension.test.ts`
- `packages/dibs/test/tools.test.ts`
- `plugins/pi/index.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | at, push |
| `packages/dibs/src/core/doctor.ts` | e, root, linkChecks, url, e, ... |
| `packages/dibs/test/dex-init.test.ts` | list |
| `packages/dibs/test/extension.test.ts` | on, args, t, registerTool, type, ... |
| `packages/dibs/test/tools.test.ts` | appendEntry, d, _k |
| `plugins/pi/index.ts` | render, lines, p, r, color, ... |

## Connected Communities

- **dibs/test +2 dirs** (3 cross-edges)
- **src/core +2 dirs · parseTodo** (1 cross-edges)
- **src/core +2 dirs · addLink** (1 cross-edges)
- **src/core +4 dirs** (1 cross-edges)
- **dibs/test +5 dirs** (1 cross-edges)
- **. +2 dirs · setup** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-113")
explore(operation:"context", task:"understand dibs/test +3 dirs", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
