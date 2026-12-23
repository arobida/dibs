# dibs for opencode

opencode loads skills from `skills/<id>/SKILL.md`, so it uses the shared `dibs` skill unchanged. Requires Node 20+.

## Install

Run from your project root:

```sh
npx -y @dibs.ai/dibs@latest setup opencode --yes
```

If `@dibs.ai/dibs` is installed globally (`npm i -g @dibs.ai/dibs`), run `dibs setup opencode --yes`. Setup initializes `.dibs/`, writes `.opencode/skills/dibs/SKILL.md`, and adds the `dibs` MCP server to `opencode.json`, or to `opencode.jsonc` if only that file exists. It does not install the TUI panel package or edit `cli.json`.

To check, start opencode in the project and ask it to load the `dibs` skill, or type `@dibs`. The command `opencode debug skill` does not exist in v2.3.0.

To install the skill from a local checkout instead:

```sh
vp run build:agent opencode        # writes dist/opencode/skills/dibs/SKILL.md

# project-local
mkdir -p .opencode/skills && cp -R dist/opencode/skills/dibs .opencode/skills/

# or global
mkdir -p ~/.config/opencode/skills && cp -R dist/opencode/skills/dibs ~/.config/opencode/skills/
```

Use `ln -s "$PWD/dist/opencode/skills/dibs" <target>/dibs` instead of `cp -R` to follow rebuilds.

Docs: https://opencode.ai/docs/skills/ (opencode also scans `.claude/skills` and `.agents/skills`).

## Tools (MCP)

To configure the MCP server manually, add this to `opencode.json`:

```json
{"mcp":{"servers":{"dibs":{"type":"local","command":["npx","-y","@dibs.ai/dibs@latest","mcp"],"environment":{"DIBS_AGENT":"opencode"}}}}}
```

If `@dibs.ai/dibs` is installed globally, use `"command": ["dibs", "mcp"]`.

## Task panel

A live task panel (views `current`/`project`/`completed`, like the Pi panel) appears above the prompt in a session view. It does not show on the start screen. The panel refreshes when the todos file changes, and every 30 seconds as a backup.

The panel is a TUI-only plugin, so add the published package to `cli.json` (docs: https://opencode.ai/docs/cli/plugins):

```json
{ "plugins": ["@dibs.ai/opencode"] }
```

For local development from a checkout, point `cli.json` at the directory instead (`"/absolute/path/to/dibs/plugins/opencode"`). opencode 2.6.7 loads the directory entry (its `package.json` exports `./tui`) and ignores a path to `plugin/tui.tsx`. From a checkout, run `vp install` at the repo root, which links the `@dibs.ai/dibs` dependency, then install the peers if your host does not supply them: `cd plugins/opencode && vp add @opencode/plugin @opentui/core @opentui/solid solid-js`.

Keys: `ctrl+shift+v` cycles the view, `ctrl+shift+t` collapses (also `/tasks-view`, `/tasks-toggle`, and the command palette). The `current` view lists the tasks that this session and its subagents started, completed or edited with the `todo_*` tools, plus their subtasks. It misses tasks changed with the `dibs` shell command, and all tasks if you set `codemode` to `false` for the dibs server. It reads the store in-process with the dibs core (`@dibs.ai/dibs`, a dependency in `plugins/opencode/package.json`), using the same trust rules as the CLI: `DIBS_TRUST=1` or a folder with `.dibs/`. It does not run `dibs` or `npx`. `vp run test:ui` checks the panel, `/tasks-view` and the refresh on opencode 2.6.7; the `ctrl+shift` keys are not tested.
