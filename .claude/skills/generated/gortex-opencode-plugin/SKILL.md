---
name: gortex-opencode-plugin
description: "Work in the opencode/plugin area — 27 symbols across 1 files (88% cohesion)"
---

# opencode/plugin

27 symbols | 1 files | 88% cohesion

## When to Use

Use this skill when working on files in:
- `plugins/opencode/plugin/tui.tsx`

## Key Files

| File | Symbols |
|------|---------|
| `plugins/opencode/plugin/tui.tsx` | o, timer, r, setCollapsed, toggle, ... |

## Entry Points

- `plugins/opencode/plugin/tui.tsx::render@66`
- `plugins/opencode/plugin/tui.tsx::setup@15`

## Connected Communities

- **src/core +3 dirs** (2 cross-edges)
- **dibs/test +4 dirs** (2 cross-edges)
- **. +3 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-106")
explore(operation:"context", task:"understand opencode/plugin", format:"gcx")
relations(operation:"usages", target:{symbol:"plugins/opencode/plugin/tui.tsx::render@66"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
