---
name: gortex-dibs-initagent
description: "Work in the dibs · initAgent area — 52 symbols across 7 files (77% cohesion)"
---

# dibs · initAgent

52 symbols | 7 files | 77% cohesion

## When to Use

Use this skill when working on files in:
- `packages/dibs/src/core/agent-verification.ts`
- `packages/dibs/src/core/demo.ts`
- `packages/dibs/src/core/init-adapter.ts`
- `packages/dibs/src/core/init-agent.ts`
- `packages/dibs/src/core/init-connection.ts`
- `packages/dibs/src/core/util.ts`
- `packages/dibs/test/init-agent.test.ts`

## Key Files

| File | Symbols |
|------|---------|
| `packages/dibs/src/core/agent-verification.ts` | agent, AgentHost, agentSetupInstruction, consent |
| `packages/dibs/src/core/demo.ts` | promptDemo |
| `packages/dibs/src/core/init-adapter.ts` | promptThings |
| `packages/dibs/src/core/init-agent.ts` | AgentSetupResult, agent, error, response, servers, ... |
| `packages/dibs/src/core/init-connection.ts` | confirmConnection |
| `packages/dibs/src/core/util.ts` | question, rl, ask |
| `packages/dibs/test/init-agent.test.ts` | confirm |

## Connected Communities

- **dibs/test +2 dirs** (5 cross-edges)
- **src/core +1 dirs** (4 cross-edges)
- **dibs/test +1 dirs** (3 cross-edges)
- **. +3 dirs** (2 cross-edges)
- **src/core +2 dirs · parseTodo** (2 cross-edges)
- **dibs/test +3 dirs** (2 cross-edges)
- **src/core +2 dirs · addLink** (1 cross-edges)
- **dibs/test +5 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-16")
explore(operation:"context", task:"understand dibs · initAgent", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
