---
name: gortex-docs-e
description: "Work in the docs · e area — 161 symbols across 1 files (98% cohesion)"
---

# docs · e

161 symbols | 1 files | 98% cohesion

## When to Use

Use this skill when working on files in:
- `docs/tag_pub_improvements.html`

## Key Files

| File | Symbols |
|------|---------|
| `docs/tag_pub_improvements.html` | Ke.grmr_xml, w, keyword.when, s, C.END_SAME_AS_BEGIN, ... |

## Entry Points

- `docs/tag_pub_improvements.html#script:1277::E_L1055`
- `docs/tag_pub_improvements.html#script:1277::p_L814`
- `docs/tag_pub_improvements.html#script:1277::Ke.grmr_ruby@940`
- `docs/tag_pub_improvements.html#script:1277::Ke.grmr_sql@1040`
- `docs/tag_pub_improvements.html#script:1277::c_L779`

## Connected Communities

- **docs +1 dirs · get** (2 cross-edges)
- **docs · Ot** (2 cross-edges)
- **docs +1 dirs · PluginState** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-2")
explore(operation:"context", task:"understand docs · e", format:"gcx")
relations(operation:"usages", target:{symbol:"docs/tag_pub_improvements.html#script:1277::E_L1055"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
