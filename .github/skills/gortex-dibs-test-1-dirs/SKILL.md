---
name: gortex-dibs-test-1-dirs
description: "Work in the dibs/test +1 dirs area — 34 symbols across 8 files (86% cohesion)"
---

# dibs/test +1 dirs

34 symbols | 8 files | 86% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/test/agent-verification.test.ts`
- `packages/dibs/test/cli-claims.test.ts`
- `packages/dibs/test/layers.test.ts`
- `packages/dibs/test/misc.test.ts`
- `packages/dibs/test/release.test.ts`
- `packages/dibs/test/scope.test.ts`
- `packages/dibs/test/sync-busy.test.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | endsWith |
| `packages/dibs/test/agent-verification.test.ts` | put, path, text |
| `packages/dibs/test/cli-claims.test.ts` | taskFile, dir |
| `packages/dibs/test/layers.test.ts` | dir, ts, dir, p |
| `packages/dibs/test/misc.test.ts` | rest, r, writeFileSync, path |
| `packages/dibs/test/release.test.ts` | fixture, d, git, dir, git, ... |
| `packages/dibs/test/scope.test.ts` | home, ctx, cfg, mk, prev, ... |
| `packages/dibs/test/sync-busy.test.ts` | adapter.create, file, calls, calls, base, ... |

## Connected Communities

- **src/core +3 dirs** (4 cross-edges)
- **src/core +5 dirs** (1 cross-edges)
- **dibs/test +3 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-69")
explore(operation:"context", task:"understand dibs/test +1 dirs", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
