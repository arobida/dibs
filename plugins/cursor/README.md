# dibs for Cursor

Cursor reads `SKILL.md` skills from `.cursor/skills/` (project) or `~/.cursor/skills/` (user), so it uses the shared skill unchanged. Requires Node 20+.

## Install

Run from your project root:

```sh
npx -y @dibs.ai/dibs@latest setup cursor --yes
```

If `@dibs.ai/dibs` is installed globally (`npm i -g @dibs.ai/dibs`), run `dibs setup cursor --yes`. Setup initializes `.dibs/`, writes `.cursor/skills/dibs/SKILL.md`, and adds the `dibs` entry to `.cursor/mcp.json`.

Restart Cursor, then look for `dibs` under Customize -> Skills. You can also run `/dibs` in chat.

To install from a local checkout instead:

```sh
nub run build:agent cursor
mkdir -p .cursor/skills && cp -R /path/to/dibs/dist/cursor/skills/dibs .cursor/skills/
```

For a user-wide skill install, copy to `~/.cursor/skills/` instead.

Docs: https://cursor.com/docs/context/skills

## Tools (MCP)

To configure the MCP server manually, add this to `.cursor/mcp.json`:

```json
{"mcpServers":{"dibs":{"command":"npx","args":["-y","@dibs.ai/dibs@latest","mcp"]}}}
```

If `@dibs.ai/dibs` is installed globally, use `"command": "dibs", "args": ["mcp"]`.
