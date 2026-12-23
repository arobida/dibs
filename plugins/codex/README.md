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
vp run build:agent codex
mkdir -p ~/.agents/skills
cp -R dist/codex/skills/dibs ~/.agents/skills/   # or: ln -s "$PWD/dist/codex/skills/dibs" ~/.agents/skills/dibs
```

## Plugin

The Codex plugin installs only the skill. Run `dibs setup codex --yes` in each project to get the task tools too. The plugin does not declare the MCP server because Codex starts plugin servers in its plugin cache folder, where dibs cannot find your project (checked on Codex 0.180.0).

```sh
codex plugin marketplace add arobida/dibs
codex plugin add dibs@dibs
```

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
