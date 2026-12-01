---
name: gortex-dibs-doctor
description: "Work in the dibs · doctor area — 34 symbols across 4 files (70% cohesion)"
---

# dibs · doctor

34 symbols | 4 files | 70% cohesion

## When to Use

Use this skill when working on files in:
- `packages/dibs/src/cli/index.ts`
- `packages/dibs/src/core/doctor.ts`
- `packages/dibs/src/core/store.ts`
- `packages/dibs/test/agent-verification.test.ts`

## Key Files

| File | Symbols |
|------|---------|
| `packages/dibs/src/cli/index.ts` | verification.trusted, verification.trusted |
| `packages/dibs/src/core/doctor.ts` | doctor, agent, status, globalRoot, path, ... |
| `packages/dibs/src/core/store.ts` | projectRoot, cwd |
| `packages/dibs/test/agent-verification.test.ts` | sessionId |

## Connected Communities

- **src/core +4 dirs** (10 cross-edges)
- **dibs/test +2 dirs** (6 cross-edges)
- **dibs/test +5 dirs** (3 cross-edges)
- **dibs/test +3 dirs** (2 cross-edges)
- **src/core +2 dirs · addLink** (2 cross-edges)
- **dibs · initConnection** (2 cross-edges)
- **. +3 dirs** (1 cross-edges)
- **dibs · toolArgs** (1 cross-edges)
- **dibs · initAgent** (1 cross-edges)
- **src/core +1 dirs** (1 cross-edges)
- **dibs/src** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-14")
explore(operation:"context", task:"understand dibs · doctor", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
