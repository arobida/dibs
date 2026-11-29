---
name: gortex-src-core-5-dirs
description: "Work in the src/core +5 dirs area — 145 symbols across 12 files (79% cohesion)"
---

# src/core +5 dirs

145 symbols | 12 files | 79% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/cli/index.ts`
- `packages/dibs/src/cli/mcp.ts`
- `packages/dibs/src/core/adapters/things/index.ts`
- `packages/dibs/src/core/ctx.ts`
- `packages/dibs/src/core/init-adapter.ts`
- `packages/dibs/src/core/store.ts`
- `packages/dibs/src/core/tasks.ts`
- `packages/dibs/src/core/util.ts`
- `packages/dibs/test/dex-init.test.ts`
- `packages/dibs/test/init-adapter.test.ts`
- `plugins/opencode/plugin/tui.tsx`

## Key Files

| File | Symbols |
|------|---------|
| `` | error, find |
| `packages/dibs/src/cli/index.ts` | added.trusted, adapter.trusted |
| `packages/dibs/src/cli/mcp.ts` | args, name, serveMcp, ctx, Id, ... |
| `packages/dibs/src/core/adapters/things/index.ts` | file, tokenFile, temp, saveThingsToken, token |
| `packages/dibs/src/core/ctx.ts` | Ctx |
| `packages/dibs/src/core/init-adapter.ts` | choice, s, interactive, config, promptThings, ... |
| `packages/dibs/src/core/store.ts` | projects, record, s, trusted, s, ... |
| `packages/dibs/src/core/tasks.ts` | ParentError, seen, p, checkParent, parent, ... |
| `packages/dibs/src/core/util.ts` | error, lines, T, readJsonl, check, ... |
| `packages/dibs/test/dex-init.test.ts` | ctx.exec, create, dir, ctx.exec |
| `packages/dibs/test/init-adapter.test.ts` | initialized, global |
| `plugins/opencode/plugin/tui.tsx` | ctx.exec |

## Entry Points

- `packages/dibs/src/cli/mcp.ts::serveMcp`
- `packages/dibs/src/core/init-adapter.ts::promptThings`

## Connected Communities

- **src/core +3 dirs** (12 cross-edges)
- **dibs/test +4 dirs** (12 cross-edges)
- **dibs · withLock** (4 cross-edges)
- **src/core +1 dirs** (3 cross-edges)
- **. +3 dirs** (3 cross-edges)
- **src/core · addId** (3 cross-edges)
- **src/core +2 dirs** (2 cross-edges)
- **dibs · doctor** (2 cross-edges)
- **. +2 dirs** (1 cross-edges)
- **src/core · parseJsonc** (1 cross-edges)
- **dibs/test +1 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-20")
explore(operation:"context", task:"understand src/core +5 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"packages/dibs/src/cli/mcp.ts::serveMcp"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
