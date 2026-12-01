---
name: gortex-docs-1-dirs-get
description: "Work in the docs +1 dirs · get area — 28 symbols across 2 files (89% cohesion)"
---

# docs +1 dirs · get

28 symbols | 2 files | 89% cohesion

## When to Use

Use this skill when working on files in:
- `docs/tag_pub_improvements.html`
- `plugins/claude-code/.claude-plugin/types/claude-code/index.d.ts`

## Key Files

| File | Symbols |
|------|---------|
| `docs/tag_pub_improvements.html` | get, computeStats, navigateTo, forceTreeRerender, renderEntryToNode, ... |
| `plugins/claude-code/.claude-plugin/types/claude-code/index.d.ts` | URL, URLSearchParams |

## Entry Points

- `docs/tag_pub_improvements.html#script:2492::renderTree`
- `docs/tag_pub_improvements.html#script:2492::flattenTree`

## Connected Communities

- **docs · escapeHtml** (4 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-4")
explore(operation:"context", task:"understand docs +1 dirs · get", format:"gcx")
relations(operation:"usages", target:{symbol:"docs/tag_pub_improvements.html#script:2492::renderTree"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
