---
name: gortex-src-core-4-dirs
description: "Work in the src/core +4 dirs area — 135 symbols across 11 files (76% cohesion)"
---

# src/core +4 dirs

135 symbols | 11 files | 76% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/cli/index.ts`
- `packages/dibs/src/cli/mcp.ts`
- `packages/dibs/src/core/ctx.ts`
- `packages/dibs/src/core/demo.ts`
- `packages/dibs/src/core/init-adapter.ts`
- `packages/dibs/src/core/store.ts`
- `packages/dibs/src/core/util.ts`
- `packages/dibs/test/dex-init.test.ts`
- `packages/dibs/test/init-adapter.test.ts`
- `plugins/opencode/plugin/tui.tsx`

## Key Files

| File | Symbols |
|------|---------|
| `` | error, startsWith |
| `packages/dibs/src/cli/index.ts` | adapterChoice.trusted, added.trusted, adapter.trusted |
| `packages/dibs/src/cli/mcp.ts` | ctx, session, act, Id, r, ... |
| `packages/dibs/src/core/ctx.ts` | Ctx |
| `packages/dibs/src/core/demo.ts` | ctx.exec |
| `packages/dibs/src/core/init-adapter.ts` | initAdapter, prompt, s, config, answer, ... |
| `packages/dibs/src/core/store.ts` | ctx, p, GlobalHomeStatus, t, name, ... |
| `packages/dibs/src/core/util.ts` | readJsonl, error, path, path, check, ... |
| `packages/dibs/test/dex-init.test.ts` | ctx.exec, ctx.exec, dir, create |
| `packages/dibs/test/init-adapter.test.ts` | initialized, global |
| `plugins/opencode/plugin/tui.tsx` | ctx.exec |

## Entry Points

- `packages/dibs/src/cli/mcp.ts::serveMcp`

## Connected Communities

- **dibs/test +2 dirs** (17 cross-edges)
- **dibs/test +5 dirs** (7 cross-edges)
- **src/core +2 dirs · addLink** (7 cross-edges)
- **src/core +2 dirs · parseTodo** (5 cross-edges)
- **src/core · addId** (3 cross-edges)
- **dibs · runFile** (3 cross-edges)
- **src/core +1 dirs** (3 cross-edges)
- **. +3 dirs** (3 cross-edges)
- **src/core · withLockSync** (2 cross-edges)
- **dibs/test +1 dirs** (1 cross-edges)
- **. +2 dirs · taskPanel** (1 cross-edges)
- **dibs · withLock** (1 cross-edges)
- **dibs · doctor** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-21")
explore(operation:"context", task:"understand src/core +4 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"packages/dibs/src/cli/mcp.ts::serveMcp"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
