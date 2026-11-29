---
name: gortex-src-core-2-dirs
description: "Work in the src/core +2 dirs area — 39 symbols across 4 files (77% cohesion)"
---

# src/core +2 dirs

39 symbols | 4 files | 77% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `packages/dibs/src/core/agent-verification.ts`
- `packages/dibs/src/core/init-agent.ts`
- `packages/dibs/test/init-agent.test.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | some |
| `packages/dibs/src/core/agent-verification.ts` | AgentHost, consent, agentSetupInstruction, agent |
| `packages/dibs/src/core/init-agent.ts` | result, key, changedPaths, exec, checks, ... |
| `packages/dibs/test/init-agent.test.ts` | confirm |

## Connected Communities

- **src/core +1 dirs** (3 cross-edges)
- **. +3 dirs** (2 cross-edges)
- **dibs/test +3 dirs** (2 cross-edges)
- **src/core +3 dirs** (2 cross-edges)
- **dibs/test +4 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-15")
explore(operation:"context", task:"understand src/core +2 dirs", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
