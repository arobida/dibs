# Contributing to dibs

Issues and pull requests are welcome. Keep changes small and covered by tests.

## Tech stack

- TypeScript (ESM). Pi loads `plugins/pi/index.ts` directly, and that file imports core from `packages/dibs/lib/`, which `vp run build` writes.
- Node 20+ at runtime (repo development uses `.node-version` with [Vite+](https://viteplus.dev) (`vp`) for tests and packaging).
- Peer dependencies: `@earendil-works/pi-coding-agent`, `@earendil-works/pi-tui`, `typebox`.

## Project structure

```
plugins/pi/index.ts      Extension entry point: tools, /todos command, shortcuts, panel, watcher
packages/dibs/src/core/todo.ts        Task type and todo.txt line parse/format/validation
packages/dibs/src/core/store.ts       Settings, scopes, store paths, migrate/scope moves
packages/dibs/src/core/config.ts      config.json reading and writing, pinned $schema URL
packages/dibs/src/core/registry.ts    Project registry in ~/.dibs/projects/projects.jsonl
packages/dibs/src/core/identity.ts    Agent name and GitHub user resolution
packages/dibs/src/core/init-adapter.ts   Consent-based project adapter selection
packages/dibs/src/core/init-connection.ts  Private Things credentials and read-only connection probe
packages/dibs/src/core/init-agent.ts     Consent-based host installation and configuration
packages/dibs/src/core/agent-verification.ts  Host detection and configuration evidence
packages/dibs/src/core/doctor.ts      Read-only installation, storage, and identity checks
packages/dibs/src/core/util.ts        Shared helpers: ~ expansion, file lock, JSONL reader
packages/dibs/src/core/tasks.ts       Actions on the dibs JSONL todos file (the one store)
packages/dibs/src/core/panel.ts       Task panel views shared by the agents
packages/dibs/src/core/live.ts        LiveTasks: a todos file's tasks, reloaded on change, for panels
packages/dibs/src/core/watch.ts       Debounced watcher for one file
packages/dibs/src/core/format.ts      Reply text and JSON for task actions
packages/dibs/src/core/links.ts       dibs:// links: make, resolve, add to Markdown
packages/dibs/src/core/prime.ts       Session context for agents (dibs prime)
packages/dibs/src/core/agents.ts      Skill folders and MCP config shape per agent
packages/dibs/src/core/tools.ts       Task tool params to store actions, shared by the MCP server and Pi
packages/dibs/src/core/ctx.ts         Ctx: host-neutral cwd/trust/session/exec
packages/dibs/src/cli/index.ts        dibs CLI
packages/dibs/src/cli/mcp.ts          dibs mcp: task tools over MCP (stdio or HTTP)
packages/dibs/src/cli/postinstall.ts  Creates ~/.dibs on package install when absent
packages/dibs/skills/     Shared skill; plugins/<name>/ overrides same paths. After an edit, copy SKILL.md to
                          plugins/codex/skills/dibs/ (Codex drops symlinks; a test compares the two)
plugins/<name>/          Per-agent integration (pi, claude-code, codex, opencode, cursor)
scripts/build-agent.ts  Builds dist/<name> = shared + agent overrides
packages/dibs/src/core/adapters/sync.ts    Adapter interface and 3-way two-way sync engine
packages/dibs/src/core/adapters/sync-all.ts  Syncs every adapter enabled in config
packages/dibs/src/core/imports/dex.ts     One-time read-only Dex import, validation and merge
packages/dibs/src/core/adapters/things/    Things 3 adapter: URL scheme writes, JXA reads, auth token file
packages/dibs/test/*.test.ts          Vitest test suite
CHANGELOG.md            Release notes
```

## Local development

Install Vite+ (`vp`, see https://viteplus.dev), then:

```sh
vp install
vp run test
pnpm --dir packages/dibs run pack:check
pi install "$PWD/plugins/pi"
```

`vp install` builds `packages/dibs/lib/` through the `prepare` script. Run `vp run build` after editing `packages/dibs/src/`. `vp run test` builds it once before the tests start; a test must not rebuild it, because other test files run it at the same time.

Run `/reload` in Pi after source changes. Pi loads `plugins/pi/index.ts` directly. Install this package once, and remove any standalone `dex-panel.ts` copy first.

Generate a codebase summary for agents with `vp dlx repomix --ignore "node_modules/**"` (repomix is not installed globally). Delete `repomix-output.xml` when done.

The package is MIT licensed (see `LICENSE`), and contributions fall under the same license.

## UI tests

`vp run test:ui` builds the core and the Claude Code plugin, then runs `packages/dibs/test/e2e/panel.lua` with `rex do`. The script opens a throwaway Rex session. For Pi, Claude Code and opencode, it starts the agent with this checkout's plugin, checks that the task panel shows, switches to the project view, and checks that a task added from the CLI appears. The test sends no prompts, so it uses no model tokens.

`vp run test:ui` is not part of `vp run test`. It needs:

- Rex. Run the test from a Rex terminal.
- `pi`, `claude` and `opencode` on `PATH`, each signed in.

All Rex-driven tests run in the dedicated testing directory `../dibs-dev`, next to the checkout (override with `DIBS_DEV_DIR`). Claude Code loads plugin modules only in a trusted folder, so trust it once:

```sh
mkdir -p ../dibs-dev && cd ../dibs-dev && claude
```

Accept the trust prompt, then run `/exit`. Panel runs go in `dibs-dev/ui/`, scenario runs in `dibs-dev/e2e/`, and scenario reports in `dibs-dev/results/<version>/`.

To test one agent, run `rex do packages/dibs/test/e2e/panel.lua agent=pi|claude|opencode`. Runs share the Claude Code folder, so a second run started during the first stops with a lock error.

## Plugin end-to-end tests

`vp run test:e2e` tests all five agent plugins (Pi, Claude Code, Codex, opencode and Cursor) against this checkout. It packs the local build, runs `dibs setup` for each agent in its own folder under `../dibs-dev/plugins/`, and sends each agent one prompt that uses every task tool except `todo_panel`, which the UI tests cover for Claude Code. It then checks the recorded tool calls and the task store. The agents run in parallel. The test also checks that:

- the installed skill loads
- `dibs` refuses a blocked task and a task claimed by another session
- `todo_wait` returns when another process completes the task

The test spends model tokens and is not part of `vp run test`. It needs `pi`, `claude`, `codex`, `opencode` and `cursor-agent` on `PATH`, each signed in. It does not need Rex.

To test some of the agents, name them: `vp run test:e2e codex cursor`. A failed run keeps its folder and prints the path; `calls.json` in each agent's folder lists the tool calls. Set `KEEP=1` to keep a passing run.

Setup for Pi, Claude Code and Codex writes to a temporary config folder, so your own installs are not changed. Wrappers around `npm` and `claude` replace the published Pi package and the GitHub marketplace with this checkout. The agents then run with your own sign-in and load the plugin that setup installed.

## Releasing

All three packages (`@dibs.ai/dibs`, `@dibs.ai/pi`, `@dibs.ai/opencode`) share one version. Each release is a repo tag `v<version>`. npm dist-tag `latest` is stable only; `dev` is the prerelease channel (`X.Y.Z-dev.N`).

Repository secrets `NPM_TOKEN` and `JSR_TOKEN` enable the tag-triggered [`.github/workflows/release.yml`](.github/workflows/release.yml) publish. Prefer that path when those secrets are set.

### Development (canary) release

Cut a prerelease from any branch with a clean tree:

```sh
vp run bump dev --dry-run              # preview next X.Y.Z-dev.N
vp run bump dev --no-publish           # bump, tag, push; CI publishes
# or publish from this machine:
vp run bump dev                        # reads the tokens from deadbolt, see Credentials
```

Install with `npm install @dibs.ai/dibs@dev` (same for `@dibs.ai/pi` and `@dibs.ai/opencode`). A `dev` release never moves `latest`. JSR has no dist-tags; core prereleases publish to JSR but do not satisfy an unpinned import.

### Production (stable) release

Stable bumps require `main`, synced with `origin/main`, and a clean tree:

```sh
vp run bump patch --dry-run            # or minor|major|x.y.z
vp run bump patch --no-publish         # bump, changelog, tag, push; CI publishes
# or publish from this machine:
vp run bump patch                      # reads the tokens from deadbolt, see Credentials
```

On stable releases, [`scripts/changelog.ts`](scripts/changelog.ts) updates `CHANGELOG.md`: it promotes a non-empty `## Unreleased` section to `## <version>`, leaves an existing `## <version>` section unchanged, or generates a `## <version>` section from non-release commits since the previous stable `vX.Y.Z` tag. Prerelease `dev` bumps leave `CHANGELOG.md` unchanged. Preview with `vp run changelog <x.y.z> --dry-run`.

### What bump and release do

[`scripts/bump.ts`](scripts/bump.ts) runs `vp run check` (type checks, lint, tests) and the build, writes the new version to every `package.json`, `jsr.json`, and plugin manifest (`plugins/claude-code/.claude-plugin/plugin.json`, `plugins/codex/plugin.json`, `.claude-plugin/marketplace.json`) along with any `CHANGELOG.md` update, commits, tags `v<version>`, and atomically pushes the commit and tag. Without `--no-publish` it then runs [`scripts/release.ts`](scripts/release.ts). With `--no-publish`, the `release` workflow publishes when the tag lands (and creates a GitHub Release for stable tags).

`vp run release` runs under `deadbolt run --env-file .env.tpl`, which sets `NPM_TOKEN` and `JSR_TOKEN` from the deadbolt items `npm-token` and `jsr-token`, then publishes core first and the agent packages after it. Core also goes to JSR when `--jsr` is set or `JSR_TOKEN` is non-empty, so a `jsr-token` item makes `vp run release` publish to JSR without `--jsr`. It requires a clean tree, matching versions in every package, a `## <version>` section in `CHANGELOG.md` for stable releases, and a `v<version>` tag that points to HEAD and matches `origin`. A stable tag must be reachable from `origin/main` (retries stay valid after later main commits). It skips registry versions already live. Preview with `vp run release:check` (or `vp run release --dry-run`). A failed push can be retried with `git push --atomic origin HEAD refs/tags/v<version>` before running the release command. Manual workflow dispatch on `release.yml` can republish an existing tag or run a dry-run.

### Credentials

- Local: store the tokens in deadbolt as API credentials named `npm-token` and `jsr-token` (`deadbolt new api credential=- --name npm-token`, token on stdin). `.env.tpl` maps them to `NPM_TOKEN` and `JSR_TOKEN`; `vp run release` and `vp run bump` read them through `deadbolt run`, which masks the values in output. `scripts/release.ts` then uses a temporary `.npmrc` that overrides `~/.npmrc`. Pass `NPM_OTP` when 2FA blocks a publish.
- If an item is missing or the store is locked, `deadbolt run` stops before the release starts. To publish without deadbolt, run `node scripts/release.ts` directly: npm falls back to `~/.npmrc`, and JSR needs `JSR_TOKEN` set.
- CI: repository secrets `NPM_TOKEN` and `JSR_TOKEN`.

### Agent plugins in a release

`bump` keeps one version across core and the agent surfaces below. Only the npm packages are uploaded to a registry. Claude Code and Codex manifests are version-checked; Cursor has no versioned package in the bump list.

| Surface | Artifact | `bump` versions it? | `release` / CI publishes it? | How users install it |
|---|---|---|---|---|
| Core | `@dibs.ai/dibs` (npm + JSR) | yes | yes | `npm i -g @dibs.ai/dibs` or `npx @dibs.ai/dibs@…` |
| Pi | `@dibs.ai/pi` (npm) | yes | yes | `pi install npm:@dibs.ai/pi` or `dibs setup pi` |
| OpenCode TUI panel | `@dibs.ai/opencode` (npm) | yes | yes | Add `"plugins": ["@dibs.ai/opencode"]` to `cli.json` ([plugins/opencode/README.md](plugins/opencode/README.md)). `dibs setup opencode` installs skill + MCP only; it does not write `cli.json` |
| Claude Code | marketplace + `plugins/claude-code` | yes (`plugin.json`, `.claude-plugin/marketplace.json`) | no npm; stable GitHub Releases attach a `dibs-claude-code-<version>.tar.gz` built by `vp run build:agent claude-code` | `/plugin install dibs --marketplace arobida/dibs`, or install from the release tarball / `dist/claude-code` |
| Codex | `plugins/codex/plugin.json` | yes | `.agents/plugins/marketplace.json` in this repo (skill only) | `dibs setup codex`, or `vp run build:agent codex` for a local plugin root |
| Cursor | skill + MCP via setup | no | no | `dibs setup cursor` copies the shared skill and MCP config from core |

Configs point `$schema` at `https://raw.githubusercontent.com/arobida/dibs/v<version>/packages/dibs/schema.json` ([`packages/dibs/src/core/config.ts`](packages/dibs/src/core/config.ts)), the release tag, so that URL returns 404 until the tag is pushed.

## Documentation

User docs start at the [README](README.md). Load the `technical-writing` skill before editing any of them. `docs/` holds internal plans, ideas and research.
