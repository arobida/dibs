---
name: gortex-docs-1-dirs-pluginstate
description: "Work in the docs +1 dirs · PluginState area — 26 symbols across 2 files (91% cohesion)"
---

# docs +1 dirs · PluginState

26 symbols | 2 files | 91% cohesion

## When to Use

Use this skill when working on files in:
- `docs/tag_pub_improvements.html`
- `plugins/claude-code/.claude-plugin/types/claude-code/index.d.ts`

## Key Files

| File | Symbols |
|------|---------|
| `docs/tag_pub_improvements.html` | P |
| `plugins/claude-code/.claude-plugin/types/claude-code/index.d.ts` | StateWrite, StateGetEvent, DeclaredEvents, AtomOptions, UpdateFunction, ... |

## How to Explore

```
analyze(operation:"communities", id:"community-78")
explore(operation:"context", task:"understand docs +1 dirs · PluginState", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
