# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

- `vp run test test/cli.test.ts` runs one test file (paths are relative to `packages/dibs`, since the script `cd`s there); add `-t "<name>"` for one test.
- `vp run build` rebuilds `packages/dibs/lib/` from `src/`. Pi and the opencode panel load core from `lib/`, not `src/`.
- `vp run build:agent <claude-code|codex|...>` assembles `dist/<agent>`: the shared `packages/dibs/skills` plus `plugins/<agent>` on top.
- `vp run test:ui` drives real agents in Rex; it is not part of `vp run test`. See CONTRIBUTING.md "UI tests" for prerequisites.
- `vp run test:e2e [agent ...]` sends a real prompt through each plugin on the local build and checks the tool calls and the store. It spends model tokens; see CONTRIBUTING.md "Plugin end-to-end tests".
- `vp run bump` and `vp run release` (`release:check` for a dry run) handle versions and publishing; see CONTRIBUTING.md.

## Architecture

dibs is one task store shared by several coding agents. Each project has a JSONL todos file under `.dibs/`; `~/.dibs/` is the global scope. A folder is trusted when it has `.dibs/` or `DIBS_TRUST=1` is set.

- **One write path.** Every task change goes through the typed functions in `packages/dibs/src/core/tasks.ts` (`createTask`, `startTask`, `completeTask`, `editTask`, `releaseTask`, `putTask`, `addTasks`, `importTodos`), which hold the file lock from `util.ts`. The Things sync, the Dex import and the demo call them rather than editing the file. `runFile(file, args)` is a thin string-argument wrapper kept as the public JSR and npm entry point; new code calls the typed functions.
- **Three surfaces over one core.** The MCP server (`src/cli/mcp.ts`, arktype schemas) and the Pi extension (`plugins/pi/index.ts`, typebox schemas) share the tool flow (`runTool`) and descriptions in `src/core/tools.ts`: change a tool there, not per surface. The CLI (`src/cli/index.ts`) parses its own flags, calls `tasks.ts` directly and keeps its help text in `src/cli/help.ts`, so a new parameter needs a change there too.
- **How each agent connects.** Pi imports core in-process. Claude Code, Codex, Cursor and opencode get the `dibs` skill plus the MCP server (`dibs mcp`); the Claude Code panel and the opencode TUI panel are separate plugin code under `plugins/<agent>/`. `src/core/panel.ts` holds the panel views they share.
- **Layering is tested.** `test/layers.test.ts` fails if `src/core` imports CLI, host or plugin code, or if one plugin imports another (the test exempts a `plugins/shared` directory, which does not exist yet). Put host-neutral logic in core and pass host details through `Ctx` (`src/core/ctx.ts`).
- **Adapters.** Things 3 is the only sync adapter (`src/core/adapters/sync-all.ts`); its token lives in `~/.dibs/adapters/things.json`, never in `config.json`. Dex is a one-time import (`src/core/imports/`), not a sync adapter.
- **Setup and doctor.** `init-*.ts` handle consent-gated setup (adapter choice, Things credentials, agent install); `doctor.ts` and `agent-verification.ts` are read-only checks. Mutating CLI commands (`setup`, `scope`, `migrate`) require `--yes` or `--dry-run`; `release` requires `--yes`.

## Release invariants

- The version must match in `packages/dibs/package.json`, `plugins/pi` and `plugins/opencode` `package.json`, `packages/dibs/jsr.json`, `plugins/claude-code/.claude-plugin/plugin.json`, `plugins/codex/plugin.json` and `.claude-plugin/marketplace.json`; `scripts/release.ts` refuses to publish otherwise.
- `X.Y.Z-dev.N` publishes to the npm `dev` tag from any branch; a stable version needs a `CHANGELOG.md` section and a tag reachable from `origin/main`.
- `vp run release` reads `NPM_TOKEN` and `JSR_TOKEN` from deadbolt through `.env.tpl` (`deadbolt run --env-file`).
