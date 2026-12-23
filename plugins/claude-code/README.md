# dibs for Claude Code

The Claude Code plugin gives Claude Code the shared `dibs` skill, the MCP tools, a session hook and a task panel. It requires Node 20+; the MCP server runs `dibs mcp` if installed globally, or `npx -y @dibs.ai/dibs@latest mcp`.

## Install

Run `dibs setup claude-code --yes`, or install directly inside Claude Code:

```
/plugin install dibs --marketplace arobida/dibs
```

That needs Claude Code 2.1.275 or later. On older versions, run `/plugin marketplace add arobida/dibs`, then `/plugin install dibs@dibs`. The remote install ships the skill and the MCP tools but not the session hook or the task panel. Stable GitHub Releases also attach `dibs-claude-code-<version>.tar.gz` (the `vp run build:agent claude-code` tree) for offline or local marketplace installs.

To install from a checkout, with the panel:

```sh
# 1. Build the plugin into dist/claude-code
vp run build:agent claude-code

# 2. Add the local marketplace and install
claude plugin marketplace add ./dist/claude-code
claude plugin install dibs@dibs
```

Verify with `claude plugin validate dist/claude-code`, then restart Claude Code to load the `dibs` skill.

## Tools (MCP)

The plugin registers the MCP server. To add it without the plugin, put this in `.mcp.json`:

```json
{"mcpServers":{"dibs":{"command":"npx","args":["-y","@dibs.ai/dibs@latest","mcp"]}}}
```

If `@dibs.ai/dibs` is installed globally (`npm i -g @dibs.ai/dibs`), use `"command": "dibs", "args": ["mcp"]`.

## Session hook

The plugin runs `npx -y @dibs.ai/dibs@latest prime --hook-json` when a session starts, resumes or is compacted. In a trusted project, the hook gives Claude the dibs workflow rule and up to 10 ready tasks. In an untrusted folder it adds nothing.

The hook needs a dibs release that has the `prime` command, which 0.1.8 does not. It always runs the npm `latest` version, even when another version is installed globally.

## Task panel

A live task panel sits above the prompt. It shows the panel title, then each task as `✓`, `◐` or `○` with its id and name, `+N more` when rows are cut, or an empty-state message. It refreshes at session start, after any `todo_` tool call, and when another agent changes a task. The panel reads tasks by calling the plugin's own dibs MCP server with `todo_panel`, a tool that returns the panel as JSON and never syncs adapters. The server holds each call for up to 10 seconds and answers when the todos file changes; with a dibs version that does not hold calls, the panel asks every 3 seconds. The panel does not run the dibs CLI, `npx`, or a shell. Tasks this session touched are tracked by the full id in each tool reply and passed to `todo_panel` as `mine`. A `tool.offer` hook keeps `todo_panel` from the model, which uses `todo_list`.

Use `/todos` to cycle views, `/todos current|project|completed` to pick one, and `/todos toggle` to collapse or expand the panel.

The panel needs Claude Code 2.1.287 or later. If the dibs MCP server is unavailable or the call fails, the panel is hidden.
