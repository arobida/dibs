---
name: gortex-dibs-test-3-dirs
description: "Work in the dibs/test +3 dirs area — 41 symbols across 6 files (78% cohesion)"
---

# dibs/test +3 dirs

41 symbols | 6 files | 78% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/test/dex-init.test.ts`
- `packages/dibs/test/extension.test.ts`
- `packages/dibs/test/tools.test.ts`
- `plugins/claude-code/.claude-plugin/types/claude-code/index.d.ts`
- `plugins/pi/index.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | at, push |
| `packages/dibs/test/dex-init.test.ts` | list |
| `packages/dibs/test/extension.test.ts` | type, t, t, exec, exec, ... |
| `packages/dibs/test/tools.test.ts` | _k, d, appendEntry |
| `plugins/claude-code/.claude-plugin/types/claude-code/index.d.ts` | URL, URLSearchParams |
| `plugins/pi/index.ts` | p, d, onChange, recursive, r, ... |

## Connected Communities

- **src/core +5 dirs** (1 cross-edges)
- **src/core +3 dirs** (1 cross-edges)
- **dibs/test +4 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-108")
explore(operation:"context", task:"understand dibs/test +3 dirs", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
