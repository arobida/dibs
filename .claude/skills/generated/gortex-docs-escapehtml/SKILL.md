---
name: gortex-docs-escapehtml
description: "Work in the docs · escapeHtml area — 43 symbols across 1 files (97% cohesion)"
---

# docs · escapeHtml

43 symbols | 1 files | 97% cohesion

## When to Use

Use this skill when working on files in:
- `docs/tag_pub_improvements.html`

## Key Files

| File | Symbols |
|------|---------|
| `docs/tag_pub_improvements.html` | shortenPath, parseSkillBlock, renderer.image, formatReadLineRange, renderEntry, ... |

## Entry Points

- `docs/tag_pub_improvements.html#script:2492::renderToolCall`
- `docs/tag_pub_improvements.html#script:2492::renderEntry`
- `docs/tag_pub_improvements.html#script:2492::renderHeader`
- `docs/tag_pub_improvements.html#script:2492::getTreeNodeDisplayHtml`

## Connected Communities

- **docs · get** (4 cross-edges)
- **docs · Re** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-3")
explore(operation:"context", task:"understand docs · escapeHtml", format:"gcx")
relations(operation:"usages", target:{symbol:"docs/tag_pub_improvements.html#script:2492::renderToolCall"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
