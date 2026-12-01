---
name: gortex-2-dirs-setup
description: "Work in the . +2 dirs · setup area — 29 symbols across 3 files (84% cohesion)"
---

# . +2 dirs · setup

29 symbols | 3 files | 84% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `plugins/opencode/plugin/tui.tsx`
- `plugins/pi/index.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | indexOf |
| `plugins/opencode/plugin/tui.tsx` | cwd, v, context, depth, panel, ... |
| `plugins/pi/index.ts` | handler |

## Entry Points

- `plugins/opencode/plugin/tui.tsx::render@66`
- `plugins/opencode/plugin/tui.tsx::setup@15`

## Connected Communities

- **dibs/test +5 dirs** (2 cross-edges)
- **. +3 dirs** (1 cross-edges)
- **dibs/test +2 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-112")
explore(operation:"context", task:"understand . +2 dirs · setup", format:"gcx")
relations(operation:"usages", target:{symbol:"plugins/opencode/plugin/tui.tsx::render@66"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
