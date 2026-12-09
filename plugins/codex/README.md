# dibs for Codex CLI

Requires Node 20+. The MCP server runs `dibs mcp` if installed globally, or `npx -y @dibs.ai/dibs@latest mcp`.

## Install

Run from your project root:

```sh
npx -y @dibs.ai/dibs@latest setup codex --yes
```

If `@dibs.ai/dibs` is installed globally (`npm i -g @dibs.ai/dibs`), run `dibs setup codex --yes`. Setup initializes `.dibs/`, writes `.agents/skills/dibs/SKILL.md` in the project and adds the `dibs` MCP server via `codex mcp add`. Restart Codex to load the skill and MCP tools. Codex invokes the skill implicitly, or you can run `$dibs`.

To install from a local checkout instead:

```sh
nub run build:agent codex
mkdir -p ~/.agents/skills
cp -R dist/codex/skills/dibs ~/.agents/skills/   # or: ln -s "$PWD/dist/codex/skills/dibs" ~/.agents/skills/dibs
```

## Plugin

`dist/codex/` is also a plugin root, holding `plugin.json` (portable format) and `skills/`. To ship it, add it to a marketplace (`.agents/plugins/marketplace.json`, entry `{"name":"dibs","source":{"source":"local","path":"./dist/codex"},"policy":{"installation":"AVAILABLE","authentication":"ON_INSTALL"},"category":"Productivity"}`), then `codex plugin marketplace add <root>` and `codex plugin add dibs@<marketplace-name>` (listed as `dibs:dibs`).

Docs: https://developers.openai.com/codex/skills, https://developers.openai.com/plugins/build/plugins

## Tools (MCP)

To configure the MCP server manually, add this to `~/.codex/config.toml`:

```toml
[mcp_servers.dibs]
command = "npx"
args = ["-y", "@dibs.ai/dibs@latest", "mcp"]
env = { DIBS_TRUST = "1" }  # Codex does not pass your shell env. Omit it if the project has a .dibs folder
```

If `@dibs.ai/dibs` is installed globally, use `command = "dibs"` and `args = ["mcp"]`.
