# Plan: give core a typed task API, one tool flow and one agent table

Status: tasks 0 to 11 done; task 12 waits on the S3 open question; task 13 (UI test run) not run. Source: an architecture review of `main` at `f72d05c`, plus a comparison with the setup code of Dex (`dcramer/dex`) and Beads (`steveyegge/beads`). Every task keeps tool replies, CLI output and the `runFile` export byte-for-byte compatible, so nothing changes for users, agents or JSR consumers.

## Findings

| # | Finding | Evidence | Severity |
|---|---|---|---|
| A1 | `runFile` takes CLI-style arguments and returns strings. Callers build argument lists, `runFile` parses them again, and callers `JSON.parse` the reply. `put` passes its expectation map in `args[2]`; `--json` switches between prose and data. | `packages/dibs/src/core/tasks.ts:58-215`; callers in `core/adapters/sync.ts`, `core/store.ts` (`findTask`), `waitTasks`, `cli/index.ts`, `cli/mcp.ts`, `plugins/pi/index.ts`, `plugins/opencode/plugin/tui.tsx` | high |
| A2 | The MCP server and the Pi extension each run their own copy of the tool flow (link dispatch, `toolArgs`, sync before list, `runFile`, sync after a change, `listNote`). They differ already: Pi handles `wait` inside `act`, and Pi does not sync after `export`. | `packages/dibs/src/cli/mcp.ts` `act()`, `plugins/pi/index.ts` `act()` | high |
| A3 | Opening a store takes two calls, `storeFile(ctx, settings(ctx, global))`, repeated 12 times. `storeFile` sounds like a lookup but creates folders, writes the project id, registers the project and seeds Hello World. `init` builds `settings({...ctx, trusted: () => true}, global)` four times in a row. | `cli/index.ts:178-182`; `core/store.ts` `storeFile` | medium |
| A4 | `store.ts` holds five concerns: JSONC config, the `~/.dibs` registry, path and scope resolution, scope and migrate moves, and `dibs://` links. `readConfig` validates `adapters` in one boolean expression. | `core/store.ts:28-40`, whole file | medium |
| A5 | Tool parameter schemas exist twice, in zod (MCP) and typebox (Pi); only the descriptions are shared. | `cli/mcp.ts`, `plugins/pi/index.ts` | low |
| A6 | The CLI is one 340-line `if` chain. The `commandFlags` table is kept by hand beside the `parseArgs` options and `help.ts`. | `cli/index.ts` | low |
| A7 | The `.pi-do` fallback is spread over `withLegacy`, `findRoot` and `localDir`. | `core/store.ts:60,89-90,98` | low |
| A8 | The Dex import writes the todos file itself under `withLock` instead of through `runFile`, breaking the one-write-path rule. | `core/imports/dex.ts` (imports `withLock`, never `runFile`) | medium |
| S1 | What setup writes for each agent is known twice. `initAgent` and `agentChecks` each branch on the agent name for skill folders, MCP config files and config keys; a new agent or a moved path means editing both. Beads keeps one recipe per agent that drives install, `--check` and `--remove` (`cmd/bd/setup.go`, `internal/recipes/`). | `core/init-agent.ts:38-100`, `core/agent-verification.ts:40-130` | medium |
| S2 | Setup cannot be undone. `dibs setup <agent>` writes skills and MCP entries; nothing removes them, so users edit agent configs by hand. Beads has `bd setup <recipe> --remove`. | `core/init-agent.ts`; no remove path in `cli/index.ts` | medium |
| S3 | Agents learn about dibs only through the skill and the MCP tool descriptions. Beads installs a SessionStart hook, `bd prime --hook-json`, that puts workflow context into every session, including after compaction (`cmd/bd/prime.go:346`, `cmd/bd/setup/claude.go:489`). dibs has no equivalent, so an agent that skips the skill never sees ready tasks. | `plugins/claude-code/`, `plugins/codex/` | low |

## Constraints

- **Reply text is a contract.** The Claude Code panel and the Pi extension read task ids out of the reply prose with `/task (\S+) "/` and `/; parent ([^\s;]+)/` (`plugins/claude-code/hooks/register.tsx:62`, `plugins/pi/index.ts:533`). Agents and tests read the same text. The prose formatter must reproduce today's strings exactly.
- **`runFile(file, args)` is public.** It is the JSR entry point (`packages/dibs/jsr.json`) and the npm `.` export. It stays, as a thin wrapper over the typed API.
- **Core modules are public by path.** The npm export `./core/*.ts` exposes every core file, and the opencode and Pi plugins import `core/store.ts` by that path. After a split, `store.ts` re-exports what moved.
- **One write path.** Every mutation still runs under `withLock` in `tasks.ts`; the typed functions replace the argument parser, not the lock.

## Decisions

- **A1: typed operations in `tasks.ts`, rendering in `format.ts`.** Add `listTasks(file, filter)`, `readyTasks`, `createTask(file, input)`, `startTask`, `completeTask`, `editTask`, `releaseClaims`, `putTask(file, task, expect?)`, `importTodos`, `exportTodos`. Each returns a result object (`{ action, task, noop, forced?, changed? }`) or `Task[]`. A new `core/format.ts` turns a result into today's prose or `--json` object. `runFile` parses `args`, calls the typed function, and formats the result. Each mutation gets its own function in place of the shared `mutate()` branches. Not chosen: a store class; plain functions on a file path match the rest of core.
- **A2: one `runTool` in `core/tools.ts`.** `runTool(ctx, action, params, { creator, claim, sync })` covers list, create, edit, status, link, link_add, resolve and wait, and returns `{ text, task? }`. The surface passes `sync` in, because Pi chains syncs and MCP logs sync errors to stderr. Pi then reads `task.id` from the result, not from the prose. `toolArgs` goes away once nothing calls it. Not chosen: moving schema registration into core; zod and typebox stay in their surfaces (see A5).
- **A3: `openStore(ctx, { global })` returns `{ file, settings }`.** It wraps `settings` plus `storeFile` and keeps their side effects. Callers that need only settings keep calling `settings`. `init` computes trusted settings once.
- **A4: split after A3.** `config.ts` (`parseJsonc`, `readConfig`, `writeConfig`, per-field validation), `registry.ts` (`Project`, `dibsHome`, registry read and write), `links.ts` (`link`, `addLink`, `resolveLink`). `store.ts` keeps resolution, `storeFile`, `initStore`, `migrate`, `setScope`, and re-exports the rest.
- **A5: a parity test, not a shared schema.** A test lists each tool's field names and required fields from both zod and typebox and asserts they match. A single schema source needs a zod-to-typebox bridge; the test costs less and catches the same drift.
- **A6: deferred.** Revisit after A1 and A2 shrink the task commands to calls into core.
- **A8: import through the typed API.** After task 3, `mergeDexTasks` writes each task with `putTask` (or one batched call under a single lock) instead of writing the file. Keep its current merge rules.
- **S1: one agent table in core.** A new `core/agents.ts` holds, per host, the skill paths, the MCP config file, the config key, the server entry shape and how to read it back. `initAgent`, `agentChecks` and the new remove path all read it. Host-specific steps that run a command (`claude mcp add`, `codex mcp add`) stay as small functions the table points to. Not chosen: user-defined recipes like Beads' `.beads/recipes.toml`; repo-committed recipes that write files are a trust-boundary risk dibs does not need.
- **S2: `dibs setup <agent> --remove`.** Consent-gated like the rest: requires `--yes` or `--dry-run`. Removes only the `dibs` MCP entry and the dibs skill folder the table names, never the whole config file. Run `claude mcp remove` / `codex mcp remove` where setup used `add`.
- **S3: `dibs prime`, decided after S1.** A command that prints a short context block (ready and in-progress tasks, plus one line on how to claim) and a `--hook-json` mode in the SessionStart envelope. The Claude Code and Codex plugins register it as a SessionStart hook. Open question below: whether the extra context per session is worth its tokens.
- **A7: needs a product call.** Removing the fallback breaks anyone still on `.pi-do/`. Options: keep it, or migrate `.pi-do` to `.dibs` on open with a release note. This plan keeps it.

## Tasks

Each task suits a Sonnet or Haiku subagent at low effort. Each ends with `vp run build` and `vp run check` passing; the reviewer runs the "Done when" check.

| # | Finding | Task | Files | Model | Done when |
|---|---|---|---|---|---|
| 0 | A1, A2 | Golden test: run every action through `runFile` (prose and `--json`, noop and forced paths, error messages) and through MCP `tools/call`; snapshot the output. Pins the reply contract before any refactor. | `test/contract.test.ts` | Sonnet | The test passes on `main` and fails if one reply word changes. |
| 1 | A1 | Extract `readTasks(file)` and `saveTasks(file, items)` from `mutate()`; add `listTasks` and `readyTasks`; `runFile` list and ready call them. | `src/core/tasks.ts` | Haiku | Task 0 passes. |
| 2 | A1 | Add `createTask`, `startTask`, `completeTask`, `editTask`, `releaseClaims` returning result objects; move reply text to `core/format.ts`; `runFile` parses args, calls, formats. | `src/core/tasks.ts`, `src/core/format.ts` | Sonnet | Task 0 passes; `mutate()` is gone. |
| 3 | A1 | Add `putTask(file, task, expect?)`, `importTodos`, `exportTodos`; switch `sync.ts`, `store.ts` `findTask`, `waitTasks` and `demo.ts` to the typed calls. | `src/core/tasks.ts`, `src/core/adapters/sync.ts`, `src/core/store.ts`, `src/core/demo.ts` | Sonnet | No `JSON.parse(await runFile(` left in `src/core`; sync tests pass. |
| 4 | A3 | Add `openStore`; replace every `storeFile(ctx, settings(...))`; compute trusted settings once in `init`. | `src/core/store.ts`, `src/cli/index.ts`, `src/cli/mcp.ts`, `src/core/demo.ts`, `plugins/pi/index.ts`, `plugins/opencode/plugin/tui.tsx` | Haiku | `grep -rn 'storeFile(.*settings('` finds nothing outside `store.ts`. |
| 5 | A2 | Add `runTool` to `core/tools.ts` on the typed API; MCP `act()` and Pi `act()` call it; Pi tracks `result.task.id`. Delete `toolArgs`. | `src/core/tools.ts`, `src/cli/mcp.ts`, `plugins/pi/index.ts`, `test/tools.test.ts` | Sonnet | Task 0 passes; neither surface imports `runFile`; Pi has no id regex. |
| 6 | A1 | CLI task commands call the typed functions and `format.ts` instead of building argument lists. | `src/cli/index.ts` | Sonnet | Task 0 and `test/cli.test.ts` pass. |
| 7 | A4 | Split `store.ts` into `config.ts`, `registry.ts`, `links.ts`; re-export from `store.ts`; break `readConfig` validation into per-field checks. | `src/core/store.ts` and the new files | Haiku | `test/layers.test.ts`, `test/config-read.test.ts` pass; plugins build unchanged. |
| 8 | A5 | Schema parity test for every `todo_*` tool. | `test/tool-schemas.test.ts` | Haiku | Removing a field from one surface fails the test. |
| 9 | A8 | Switch `mergeDexTasks` to `putTask`; drop its direct file write and `withLock` import. | `src/core/imports/dex.ts`, `test/dex-init.test.ts` | Haiku | `grep -n withLock src/core/imports/dex.ts` finds nothing; Dex tests pass. |
| 10 | S1 | Golden test first: for each host, run `initAgent` in a temp `HOME` and cwd and snapshot the files written; run `agentChecks` and snapshot the results. Then move the per-host paths and shapes into `core/agents.ts` and make both functions read it. | `src/core/agents.ts`, `src/core/init-agent.ts`, `src/core/agent-verification.ts`, `test/agents.test.ts` | Sonnet | Snapshots unchanged; `grep -c 'agent === ' init-agent.ts agent-verification.ts` drops to the command-running steps only. |
| 11 | S2 | Add `removeAgent(ctx, agent, { dryRun })` driven by the table; wire `dibs setup <agent> --remove` with the `--yes`/`--dry-run` gate; update `help.ts`. | `src/core/init-agent.ts`, `src/cli/index.ts`, `src/cli/help.ts`, `test/cli.test.ts` | Sonnet | In a temp `HOME`, setup then remove leaves every config file as it was before setup, other MCP servers intact; doctor reports the agent as not configured. |
| 12 | S3 | Only if the open question is answered yes: add `dibs prime` and `--hook-json`; register the hook in the Claude Code and Codex plugins; doctor checks the hook. | `src/cli/index.ts`, `plugins/claude-code/`, `plugins/codex/`, `src/core/agent-verification.ts` | Sonnet | A new Claude Code session shows the ready tasks without calling a tool. |
| 13 | all | Review the whole diff; run `vp run test:ui` against a dev build to confirm the Claude Code and Pi panels still track ids. | none | Opus (review) | UI tests pass. |

Order: 0 first. 1, 2, 3 run in sequence (same file). 4 can run beside 1 to 3. 5 and 6 need 2 and 4. 7 needs 4. 8 is independent. 9 needs 3. 10 is independent of 0 to 9; 11 and 12 need 10. 13 runs last.

## Costs

- Task 0's snapshots make deliberate wording changes cost one snapshot update each.
- Task 11 edits users' agent configs; a bug there deletes their settings. Its test must cover a config that holds other servers.
- `tasks.ts` grows in exported surface; the new functions are public through `./core/*.ts` once released, so their signatures become a compatibility promise.

## Open questions

- S3: is a SessionStart context block worth its tokens in every session, or is the skill enough? Task 12 waits on this.

- A7: keep the `.pi-do` fallback, or migrate on open? The plan keeps it.
- Export the typed functions from the JSR entry point too, or keep JSR at `runFile` only? The plan keeps JSR unchanged.
