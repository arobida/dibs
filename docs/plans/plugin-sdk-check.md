# Plan: check every agent plugin against its host's SDK

Six independent checks compare each dibs plugin, and the MCP server they share, with the host's current docs and types. A last task confirms the findings and proposes fixes. The checks change no plugin code.

The leads below come from reading the repo on 2026-12-24. They are places to look first, not confirmed defects.

## Scope

| Target | Files | Installed host | Checked by `tsc` today |
|---|---|---|---|
| Claude Code | `plugins/claude-code`, `.claude-plugin/marketplace.json` | 2.1.357 | No, `tsconfig.json` excludes it |
| Pi | `plugins/pi` | 1.11.0 (repo types: 1.10.0) | Yes |
| opencode | `plugins/opencode` | 2.6.7 (repo types: 2.5.1) | Yes |
| Codex | `plugins/codex` | 0.180.0 | No code to check |
| Cursor | `plugins/cursor` (README only) | cursor-agent 2026.12.23 | No code to check |
| MCP server | `packages/dibs/src/cli/mcp.ts` | `@modelcontextprotocol/server` ^2.5.0 | Yes |

What `dibs setup` writes for each host is in scope too: `packages/dibs/src/core/agents.ts` and `init-agent.ts`.

Out of scope: new features, panel redesigns, and the task store itself.

## How to run each check

1. Start the dibs task linked in the section.
2. Read the host's current docs and the types of the installed version. Record the URL or type file, the version and the date for each rule you rely on.
3. List every host API, manifest field and config key the plugin uses. Mark each one correct, deprecated, undocumented or wrong.
4. Look for a host feature that replaces code we wrote by hand.
5. Test in throwaway config, as `packages/dibs/test/e2e/plugins.ts` does. Leave the user's own agent config alone.
6. Add each finding to [Findings](#findings), then complete the task with a one-line result.

The six checks can run in parallel, one low-effort subagent on a smaller model per check. The main session reviews each finding against its source before accepting it.

## Claude Code

Docs: [plugin manifest](https://code.claude.com/docs/en/plugins-reference), [hooks](https://code.claude.com/docs/en/hooks), and the mods pages cited in [agent-ui-overlays.md](../research/agent-ui-overlays.md).

- Run `claude plugin validate` on the repo root and on `dist/claude-code`.
- Typecheck `hooks/register.tsx` against the SDK types. No repo check covers it.
- Confirm that `types` in `plugin.json` resolves from the plugin root, and that the manifest supports the field.
- Check each event and call in `register.tsx`: `session.start`, `tool.offer`, `tool.call`, `command.run`, `ui.render`, `$.mcp.call`, `$.clock.every` and `$.command.register`.
- Check whether the 3-second timer needs cleanup when the plugin reloads or the session ends.
- Check that the `SessionStart` matcher covers every session source where the task list is useful, including `clear`.
- Check that the `skills` symlink survives a marketplace install on each supported platform.
- [Check the Claude Code plugin](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-9ac9c6)

## Pi

Docs: the extension docs and `.d.ts` files shipped with `@earendil-works/pi-coding-agent`.

- Check tool registration, result shape and error reporting for all eight tools.
- Check session events, claim release and file watcher cleanup on reload, session switch and exit.
- Check the widget and `/todos` command calls against the current UI API.
- Run `tsc` against Pi 1.11.0, the installed version.
- Decide whether the `*` peer ranges should have a minimum version.
- [Check the Pi extension](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-d7fa1b)

## opencode

Docs: [TUI plugins](https://opencode.ai/docs/build/plugins/cli), [plugins](https://opencode.ai/docs/plugins), [MCP servers](https://opencode.ai/docs/mcp-servers).

- Check `Plugin.define`, the slot, keybinding, command and event calls in `plugin/tui.tsx` against the 2.6.7 types.
- Check that the `./tui` export and the peer ranges match what the plugin loader expects. `@opencode/plugin` is `*`.
- Check the `opencode.json` entry that setup writes, and whether setup can now add the panel to `cli.json` safely.
- Retest the README claims that name opencode 2.3.0 and 2.3.2.
- [Check the opencode plugin](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-5876fa)

## Codex

Docs: [build plugins](https://developers.openai.com/plugins/build/plugins), [use plugins](https://learn.chatgpt.com/docs/plugins), [skills](https://developers.openai.com/codex/skills).

- Validate `plugin.json` against the schema it declares.
- Confirm where Codex expects the manifest. Ours is at the plugin root.
- Check whether the plugin should declare its MCP server. The manifest has no MCP entry, so a plugin install may ship the skill without the tools.
- Install `dist/codex` from a local marketplace in a throwaway `CODEX_HOME`, then confirm that the skill and tools load.
- Check whether Codex hooks can run `dibs prime` at session start.
- [Check the Codex plugin](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-e51930)

## Cursor

Docs: [plugins](https://cursor.com/docs/plugins), [plugin reference](https://cursor.com/docs/reference/plugins), [skills](https://cursor.com/docs/context/skills). On 2026-12-24 all three redirected to `docs.grok.com/build`, so first confirm which product and version those pages describe.

- Check the skill folder and the `.cursor/mcp.json` entry that setup writes.
- Confirm that both the Cursor app and `cursor-agent` load them.
- Decide whether a native plugin manifest is worth adding. dibs ships none today.
- [Check the Cursor integration](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-9121ae)

## MCP server

Docs: the types and README of the installed `@modelcontextprotocol/server`, and the MCP specification version it implements.

- Check the tool schemas, annotations and error results.
- Check that a cancelled `todo_wait` or held `todo_panel` call stops waiting and releases its watcher.
- Check client identity from the handshake, and stdio shutdown.
- Check the HTTP mode: local-only binding, and host and origin validation.
- [Check the shared MCP server](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-983c2c)

## Confirm findings and propose fixes

This task is blocked until all six checks are complete.

- Reproduce each finding, and drop the ones that do not hold.
- Rank the rest: broken for users, deprecated, then cleanup.
- Create one dibs task per fix, with its test, and link it from Findings.
- Ask the owner which fixes to make before changing plugin code.
- [Confirm findings and propose fixes](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-efeea8)

## Done when

- Every row in Scope has a result in Findings, including "no problems found".
- Every finding cites a doc URL or type file, with its version and date.
- Each accepted fix has its own dibs task.

## Findings

Use one row per finding.

| Plugin | Finding | Source, version, date | Severity | Fix task |
|---|---|---|---|---|
| Pi | `/reload` releases the session's task claims, so another agent can take a started task (`plugins/pi/index.ts:170`). The shutdown handler ignores `event.reason`. | Pi `docs/extensions.md`, "session_shutdown", 1.11.0, 2026-12-24 | Broken for users | [Pi: keep task claims on /reload](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-33041a) |
| Pi | Tool replies are never truncated (`plugins/pi/index.ts:104`). A 61-task store gave a 69,853-byte `todo_list` reply; Pi's limit is 50KB or 2000 lines. | Pi `docs/extensions.md`, "Output Truncation", 1.11.0, 2026-12-24 | Broken for large stores | [Cap todo_list output](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-72a25f) |
| Pi | Tools set no `annotations`, so Pi treats read-only tools as possibly destructive. | Pi `docs/extensions.md`, "Tool Exposure", 1.11.0, 2026-12-24 | Cleanup | [Add tool annotations and accept null optional fields](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-383b8c) |
| MCP server | Over HTTP, a cancelled or disconnected `todo_wait` keeps running until its timeout, up to 3600 seconds (`packages/dibs/src/cli/mcp.ts`, the `/mcp` route). Stdio cancels correctly. | [Cancellation](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/cancellation), SDK 2.5.0, 2026-12-24 | Broken for HTTP users | [MCP: serve through serveStdio and createMcpHandler](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-64cd37) |
| MCP server | The server is wired by hand, so it does not serve protocol 2026-07-28. The SDK's `serveStdio` and `createMcpHandler` serve both versions, and the second stops work when the client disconnects. | SDK README and `dist/createMcpHandler-*.d.mts`, 2.5.0, 2026-12-24 | Outdated | [MCP: serve through serveStdio and createMcpHandler](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-64cd37) |
| MCP server | Tools set no annotations, so clients must assume that read-only tools may be destructive. | [Schema](https://modelcontextprotocol.io/specification/2025-11-25/schema), 2026-12-24 | Cleanup | [Add tool annotations and accept null optional fields](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-383b8c) |
| MCP server | Optional fields reject `null`, although `runTool` is written to accept it, and the error text repeats the field description instead of the expected type. | `mcp.ts` schemas and `src/core/tools.ts:63`, 0.1.9, 2026-12-24 | Cleanup | [Add tool annotations and accept null optional fields](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-383b8c) |
| MCP server | `localhostHostValidation()` runs twice, because `createMcpHonoApp()` already adds it. | `@modelcontextprotocol/hono` 2.0.2 `dist/index.mjs`, 2026-12-24 | Cleanup | [MCP: serve through serveStdio and createMcpHandler](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-64cd37) |
| Cursor | `cursor-agent` does not load the dibs MCP server until the user approves it, and neither setup nor the README says so (`packages/dibs/src/core/init-agent.ts:122`). `mcp list` prints `dibs: not loaded (needs approval)`. The e2e test passes `--approve-mcps`, which hides this. | `cursor-agent mcp list` and `mcp --help`, 2026.12.23-045d656, 2026-12-24 | Broken for CLI users until approved | [Cursor: tell users to approve the MCP server](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-f1da83) |
| Cursor | The README's manual MCP entry leaves out `DIBS_AGENT=cursor`, which setup writes. The effect on `created_by` was not reproduced. | `plugins/cursor/README.md:33` and `packages/dibs/src/core/agents.ts:27`, 0.1.9, 2026-12-24 | Cleanup | [Cursor: tell users to approve the MCP server](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-f1da83) |
| Cursor | `doctor` looks for the skill only in `.cursor/skills`, but Cursor also reads `.agents/skills`, `.claude/skills` and `.codex/skills` (`packages/dibs/src/core/agents.ts:26`). | [Skills](https://cursor.com/docs/context/skills), unversioned, 2026-12-24 | Cleanup | [Cursor: tell users to approve the MCP server](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-f1da83) |
| Claude Code | The task panel stays hidden after `/clear` until a task changes. `/clear` resets `$.state`, but the module variable `last` survives, so an unchanged reply is skipped (`plugins/claude-code/hooks/register.tsx:35`). By the docs, `/resume` and `/branch` do the same. Reproduced with stubs, not in a live session. | [Mods interface](https://code.claude.com/docs/en/plugins/mods/interface), "Keep state", 2026-12-24 | Broken for users | [Claude Code: restore the panel and session context after /clear](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-5bb849) |
| Claude Code | The `SessionStart` matcher leaves out `clear` and `fork`, so after `/clear` Claude gets no workflow rule or ready tasks (`plugins/claude-code/hooks/hooks.json:6`). | [Hooks](https://code.claude.com/docs/en/hooks), "SessionStart", 2026-12-24 | Broken for users | [Claude Code: restore the panel and session context after /clear](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-5bb849) |
| Claude Code | The README says the panel needs 2.1.287, but `tool.offer` needs 2.1.328. Version 2.1.327 rejects the module, so it has no panel and no `/todos`. | `claude plugin validate` on 2.1.327 and 2.1.328, 2026-12-24 | Broken on older versions | [Claude Code: restore the panel and session context after /clear](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-5bb849) |
| Claude Code | The README says the MCP server runs a global `dibs` when installed. `.mcp.json` always runs `npx`. | `plugins/claude-code/.mcp.json`, 0.1.9, 2026-12-24 | Cleanup | [Claude Code: restore the panel and session context after /clear](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-5bb849) |
| Claude Code | The plugin and marketplace descriptions mention only the skill. | `.claude-plugin/marketplace.json`, `plugin.json`, 0.1.9, 2026-12-24 | Cleanup | [Claude Code: restore the panel and session context after /clear](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-5bb849) |
| Codex | Installing the Codex plugin gives the skill but no task tools, and the README does not say so. Declaring the server in the plugin is not a fix: Codex starts plugin servers in the plugin cache folder, not the project. | [Build plugins](https://developers.openai.com/plugins/build/plugins) and `codex mcp list --json`, 0.180.0, 2026-12-24 | Broken for plugin installs | [Codex: make plugin installs give a working setup](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-9fc474) |
| Codex | Codex accepts this repo as a marketplace through `.claude-plugin/marketplace.json` and installs the Claude Code plugin: no skill, and an MCP server labelled `claude-code`. | [Build plugins](https://developers.openai.com/plugins/build/plugins) and a local install, 0.180.0, 2026-12-24 | Broken for users who add the repo | [Codex: make plugin installs give a working setup](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-9fc474) |
| Codex | A Codex `SessionStart` hook could run `dibs prime`; dibs ships none. Not tested in a session. | [Hooks](https://learn.chatgpt.com/docs/hooks), 0.180.0, 2026-12-24 | Optional feature | None: optional |
| opencode | Setup and doctor know only the old `mcp.dibs` config shape. With `mcp.servers.dibs` present, setup adds a second `mcp.dibs` entry and reports success. Neither reads `opencode.jsonc`. | [MCP servers](https://opencode.ai/docs/mcp-servers) and a setup run, 2.6.7, 2026-12-24 | Broken for users of the current shape | [opencode: use the mcp.servers config shape](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-d7e29d) |
| opencode | The panel's Current view probably stays empty. It needs a tool's output, but Code Mode, the default, records MCP calls in `metadata.toolCalls` without output (`plugins/opencode/plugin/tui.tsx:47`). Not reproduced: it needs a model prompt. | [MCP servers](https://opencode.ai/docs/mcp-servers) and `packages/dibs/test/e2e/opencode-log.mjs`, 2.6.7, 2026-12-24 | Probably broken for users | [opencode: fill the Current view from Code Mode calls](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-0dffef) |
| opencode | `doctor` checks a project `cli.json`, which opencode does not read, and skips object plugin entries. | [CLI config](https://opencode.ai/docs/cli/config), 2026-12-24 | Cleanup | [opencode: use the mcp.servers config shape](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-d7e29d) |
| opencode | The `@opentui` peer ranges allow 0.6.6, but `@opencode/plugin` 2.6.7 needs 0.8.0. | `@opencode/plugin` `package.json`, 2.6.7, 2026-12-24 | Cleanup | [opencode: fill the Current view from Code Mode calls](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-0dffef) |

## Tracking

The parent task is complete when the seven tasks linked above are complete.
- [Check all agent plugins against their SDKs](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-713b00)
- [Fix the plugin SDK check findings](dibs://79114510-f981-49f5-9929-aa15d25479c9/dibs-7ee6a3)
