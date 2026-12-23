# Changelog

## Unreleased

- `dibs mcp` also serves MCP protocol 2026-07-28, over stdio and HTTP. Clients on the 2025 versions work as before.
- Over HTTP, `todo_wait` stops when the client disconnects. Before, it ran until its timeout, up to an hour. A 2025-protocol client that cancels but stays connected still has to wait for the timeout.
- MCP and Pi `todo_list` cuts a list over 50 KB to whole tasks and ends it with an `{omitted, note}` object that says how to narrow it. `dibs list` still prints everything.
- MCP and Pi tools say whether they are read-only or may overwrite data, so a host can skip needless confirmations. `todo_link`, `todo_link_resolve` and `todo_wait` are read-only; `todo_list` is not, because it syncs adapters.
- MCP tools accept `null` for an optional field as not given, and a validation error names the expected type instead of repeating the field's description.
- opencode: the panel's Current view lists the tasks the session worked on. Before, it stayed empty, because opencode reports MCP calls in a shape the panel did not read. The view counts subagents' tasks and leaves out other sessions'.
- `@dibs.ai/opencode` needs `@opentui/core` and `@opentui/solid` 0.8.0 or later, as `@opencode/plugin` does.

## 0.1.10

- Pi: `/reload` keeps the session's task claims. Before, it released them, so another agent could take a started task.
- opencode: `setup` writes the current `mcp.servers.dibs` config, and `setup`, `setup --remove` and `doctor` read both config shapes in `opencode.json` and `opencode.jsonc`. Before, `setup` could add a second `dibs` entry that opencode ignored.
- opencode: `doctor` no longer looks for a project `cli.json`, which opencode does not read, and accepts plugin entries written as objects.
- Claude Code: the task panel comes back after `/clear`, `/resume` and `/branch`, and the session hook also runs after `/clear` and in forked sessions. The panel needs Claude Code 2.1.328 or later; the README said 2.1.287.
- Cursor: `setup` and the README say to approve the MCP server with `cursor-agent mcp enable dibs`. `doctor` also finds the skill in `.agents`, `.claude` and `.codex`.
- Codex: this repo is a Codex plugin marketplace, and its plugin installs the skill. Before, Codex installed the Claude Code plugin from it. The task tools still need `dibs setup codex`.
- Installing the Claude Code plugin from the marketplace (`dibs setup claude-code`) now includes the task panel and the session hook. Before, it installed only the skill and the MCP tools.

## 0.1.9

- Breaking: `dibs mcp --global` is rejected. Remove the flag from MCP server entries that pass it, or the server does not start.
- Breaking: dibs no longer reads `.pi-do/` or `~/.pi-do/`. Rename the folder to `.dibs/` (or `~/.dibs/`) to keep its tasks.
- Breaking: `setup <agent>`, `scope` and `migrate` write only with `--yes`; without it they exit with the command to run. `--dry-run` previews `init`, `setup`, `demo`, `sync`, `scope` and `migrate`. `migrate` accepts only `.dibs` or `.agents/dibs`.
- Breaking: `complete` refuses a task while any of its blockers is open, as `start` already did; the creator's `--force` overrides. The blocked error names `todo_wait` / `dibs wait` with the blocker ids, and the dibs skill tells a blocked agent to wait and retry instead of stopping.
- Breaking: adapters sync only tasks whose `human` matches `adapters.<name>.human`, which now defaults to `"me"`. Agent tasks no longer appear in Things. If dibs cannot find your GitHub user, sync fails until you set `DIBS_USER` or `git config github.user`.
- Breaking: a new task has no `human` unless you set one. Before, `create` and `todo_create` assigned it to your GitHub user.
- `dibs mcp --http [port]` serves the task tools over HTTP on `127.0.0.1` at `/mcp` (default port 7531). Over HTTP, `todo_status` is refused unless the server is started with `DIBS_SESSION`, and then all clients share that claim owner.
- The MCP server names the agent in `created_by` and `completed_by` from the client's MCP handshake when `DIBS_AGENT` is unset.
- The CLI claim owner is `cli:` plus the first of `DIBS_SESSION`, `CODEX_THREAD_ID`, `CLAUDE_CODE_SESSION_ID` or the agent name, so Codex and Claude Code sessions no longer share a claim. Claims made before the upgrade belong to `cli:codex` or `cli:claude-code`; the new session owners cannot complete those tasks, and `dibs release <id> --yes` frees them.
- `dibs release <id> --yes` clears a task's claim, whoever holds it, and leaves the task started.
- `start` refuses a completed task, even with `--force`. Create a new task for follow-up work.
- `complete` names the tasks it unblocked; `--json` adds `unblocked`, a list of ids.
- MCP and Pi `todo_list` take `open: true` to return only tasks that are not completed.
- A blank task id is an error. Before, it could match any task.
- `export` leaves out parent and blocker links to tasks that are not in the export, so the file imports cleanly, and lists them (`dropped` with `--json`).
- `create` rejects a blank id in `--blocked-by`, such as `""` or `a,`. Before, it dropped the blank and could create a task that looked ready too early. `edit --blocked-by ""` still clears the blockers.
- `dibs list --open` returns only tasks that are not completed.
- `export` names the fields it leaves out because a newer dibs wrote them (`unknown` with `--json`).
- `scope --dry-run` refuses when `~/.dibs` is not writable, as the real run does, and a `.lock` file left by a crash no longer blocks a scope move.
- `init --from dex` succeeds on a store with fields from a newer dibs when there is nothing to import.
- Two simultaneous first runs with a read-only `~/.dibs` use the same project id.
- `link` escapes `[`, `]` and `\` in task names, and `resolve` reads any link label.
- `dibs://` links resolve in the current copy of a project (such as a git worktree) before the registered one.
- `todo_link_add` skips headings inside code fences, keeps the file's mode and symlink, and no longer risks cutting the file short on a failed write.
- `setup` and `setup --remove` leave a symlinked MCP config, or one with comments or trailing commas, unchanged and print the manual step. A rewritten config keeps its file mode.
- `setup --remove` deletes the skill file only when it equals the shipped one, and keeps other files in its folder.
- A read-only or sandboxed `~/.dibs` no longer stops commands, including `init`. A new or moved project is then not registered, `link` and `scope` fail for it, and `doctor` warns.
- A cut-off last line in the project registry no longer corrupts it on the next registration, and two first runs no longer truncate it.
- `scope` moves only `todos/` and `sync/` and keeps your other files in both folders. `scope --dry-run` creates no files.
- `scope` and `migrate` wait for a running sync, and `sync` stops when the store was moved or deleted, so a move no longer duplicates tasks in Things.
- A store with fields written by a newer dibs can be read but not changed, and `doctor` warns about it.
- `dibs prime` prints the workflow rule and up to 10 ready tasks; `--hook-json` wraps them for a Claude Code SessionStart hook. The Claude Code plugin runs it on startup, resume and compact, and `doctor` checks the hook is installed. It also says how to read and write `dibs://` links.
- `dibs setup <agent> --remove` undoes setup: it deletes the dibs skill and the `dibs` MCP entry and keeps other servers. It needs `--yes` or `--dry-run`.
- Release docs list which agent plugins npm/CI publish, and which ship only as versioned manifests or setup copies. Stable GitHub Releases attach a Claude Code `build:agent` tarball. `dibs setup opencode` states that the TUI panel still needs a manual `cli.json` `plugins` entry.
- Runs on Node 20 or later (`engines.node` is `>=20`).
- `dibs setup [pi|claude-code|codex|opencode|cursor] [--list]`: lists agent setup status, or configures one agent and runs `doctor`.
- `dibs init -y` (`--yes`) accepts non-interactive defaults and leaves Things off unless already configured.
- `dibs -v` / `--version` prints the version.
- Installing `@dibs.ai/dibs` creates `~/.dibs/` (`config.json`, `projects/projects.jsonl`) when absent; `DIBS_NO_POSTINSTALL=1` skips it. `init` creates it too, and `doctor` reports its state as `global-home`.
- `@dibs.ai/pi` bundles the dibs skill; `@dibs.ai/opencode` marks its opencode peers optional.
- `create`, `start`, `complete`, `edit` and `link` print a JSON object with `--json`. `wait --json` includes `elapsed_seconds`.
- `create --idempotency-key k` returns the existing task when the key was used before. Re-running `start` or `complete` under the same claim is a no-op; `complete --force` updates a completed task's result.
- Flag forms for positional arguments: `create --name`, `--id` on `start`, `complete`, `edit`, `wait` and `link`, and `resolve --target`. `import --stdin` (or `-`) reads todo.txt from a pipe. `export` never overwrites a file.
- `dibs task <list|ready|create|start|complete|edit|wait>` aliases the flat task verbs.
- `dibs --help` lists commands on one screen; `dibs <command> --help` shows that command's options and examples. Unknown commands and flags fail with a pointer to the help.
- The Things `config.json` schema says the token is entered at the hidden `dibs init --connect` prompt or set with `DIBS_THINGS_TOKEN`; it no longer names the removed `/todos connect things` command.
- Prereleases publish as `X.Y.Z-dev.N` under the npm `dev` dist-tag: `npm install @dibs.ai/dibs@dev`. `latest` stays on stable releases.
- `created_by` and `completed_by` name the host agent (`claude-code`, `codex`, `pi`) when `DIBS_AGENT` is unset. The Claude Code plugin and `dibs setup` for Codex, Cursor and opencode set `DIBS_AGENT` in the MCP server's environment; existing MCP entries are not rewritten.
- MCP and Pi `todo_create` take `idempotency_key` and `human`, like `create --idempotency-key` and `--human`.
- With `--json`, CLI errors print `{"error": "..."}` on stdout (exit 1). Unknown flags print `Unknown flag: --x` and the command's `--help`. `export --json` prints `{action, file, count, skipped}` (plus `text` without a file); `export <file>` prints the count.
- The Hello World task in a new store gets a project-prefixed id (`proj-1a2b3c`), not a UUID. `demo --dir` accepts a folder holding only an empty `.dibs/`.
- `dibs panel` truncates rows to the terminal width (`COLUMNS`). Help lines fit in 100 columns. `init` prompts print no cursor escapes under `NO_COLOR=1` or `TERM=dumb`. `doctor` lists each config path once.
- The opencode and Claude Code panels follow the todos file, so changes from other agents show up right away. Before, they re-read it every 3 seconds. `todo_panel` takes `since`, the last reply, and waits up to 10 seconds for a change.
- A sync killed partway no longer duplicates tasks: the next one picks up where it stopped. Until a new Things to-do is linked, its notes end with `[dibs:<task id>]`.
- `vp run release` and `vp run bump` read the npm and JSR tokens from the deadbolt items `npm-token` and `jsr-token` (`.env.tpl`). A `jsr-token` item also publishes core to JSR without `--jsr`.

## 0.1.8

- `dibs demo [--agents 1|3] [--dir path]`: sets up the "I ❤️‍🔥 DIBS" demo in a throwaway folder: four linked tasks, a `plan.md` and an ASCII-art guide, plus the prompt for one agent or three. `dibs init` offers it, and `init --demo` runs it without asking. The page ends with a Credits footer, one card per task naming the agent that completed it.
- Task field `completed_by`: the agent that completed the task, in the same form as `created_by`. The CLI, MCP and Pi set it on `complete`, and todo.txt export carries it as `dibsdone:`.
- The setup check now lists `todo_wait` among the tools an agent must find in its tool inventory.

- `dibs wait <id...>`, MCP and Pi tool `todo_wait`: block until tasks complete (e.g. blockers) instead of polling `todo_list`. Returns completed tasks and any ids still open at the timeout; the CLI exits 2 if any are open.
- MCP and Pi tool `todo_link_add`: writes a task's `dibs://` link into a Markdown file as a list item, at the end of a named heading's section or of the file. Agents no longer type `dibs://` URLs themselves, and the skill says not to.

- Renamed the MCP and Pi tool `todo_resolve` to `todo_link_resolve`. Agents read "resolve" as "mark done". The dibs skill now says to resolve a `dibs://` link before acting on it, and never to take the id out of the URL by hand.

- Claude Code task panel reads tasks through the plugin's MCP server, not a login shell and the dibs CLI. The shell made Claude Code exit at startup for zsh users whose startup files take about a second.

- MCP tool `todo_panel`: the task panel as JSON for agent UIs, without an adapter sync. The Claude Code plugin keeps it from the model.

- opencode task panel reads the store in-process with the dibs core, not by running the dibs CLI.

- opencode README: `cli.json` points at the `agents/opencode` directory; opencode 2.3.2 ignores a path to `plugin/tui.tsx`.

- `vp run test:ui`: a Rex-driven UI test for the Pi, Claude Code and opencode task panels.

- Find the project from any subfolder: the CLI walks up to the nearest folder with `.dibs/`, `.agents/dibs/` or `.pi-do/`, never the home folder or `~/.dibs`.

- Untrusted folders keep one temp store per folder (`DIBS_SESSION` overrides the key), so tasks persist across CLI calls in the same folder.

- CLI claims: `start` claims a task as `cli:<DIBS_SESSION or DIBS_AGENT or cli>` until `complete` or `--force`, and `ready` hides claimed tasks.

- `start` and `complete` refuse a task claimed by another live owner unless the new `--force` flag is given.

- `dibs scope` moves `sync/` with `todos/`, and a project's own `config.json` applies in both scopes.

- `dibs sync` prints `<adapter>: skipped, another process is syncing` when another process holds that adapter's sync, instead of waiting.

- todo.txt export and import carry blockers as `dibsblocked:` tags.

- `config.json` `$schema` is pinned to the version that created the file and is never rewritten on read.

- `todos/lists.jsonl` is no longer created.

- MCP and Pi `todo_edit` with an empty `human` clears the human; CLI `create` and `edit --human me` resolve to your GitHub user.

- `dibs scope` rejects any word other than `project` or `global`.

- `dibs sync` no longer fails when a remote task is un-started.

- Sync keeps local changes that Dex cannot store: a cleared description is now sent, and result edits on completed tasks stay local.

- Sync no longer overwrites a local edit made while it runs.

- Stale-lock recovery can no longer admit two processes.

- Panels track tasks named by a short id.

- Claude Code and opencode panels run `dibs` from PATH when installed.

- JSR no longer publishes the broken `./cli` export.

- Run the CLI on Node 26+: the package ships compiled JS in `lib/`, so `npx -y @dibs.ai/dibs` works without Bun.

- Agent integrations and MCP configs call `npx -y @dibs.ai/dibs` instead of `bunx @dibs.ai/dibs`.


- Add `dibs mcp`: an MCP server over stdio (`src/cli/mcp.ts`) with six tools, `todo_list`, `todo_create`, `todo_edit`, `todo_status`, `todo_link` and `todo_resolve`. The Claude Code plugin registers it; the Codex, opencode and Cursor READMEs show the config.

- Add task attribution: `created_by` and `human` fields (todo.txt `dibsby:`/`dibshuman:`), `--human` on `create`/`edit`/`list`/`ready`, `DIBS_AGENT`/`DIBS_USER`, and `adapters.<name>.human` to sync only one human's tasks.
- Add `dibs sync`: syncs every adapter enabled in config; shares `syncAll` (`src/core/adapters/sync-all.ts`) with the Pi extension.
- Add `dibs` CLI (`src/cli`) over the shared core: `list`, `ready`, `create`, `start`, `complete`, `edit`, `import`, `export`, `link`, `scope`, `migrate`. Trusted if `DIBS_TRUST=1` or the project has an `.dibs/` folder; otherwise it uses the temp store.
- Split code into layers: `src/core` (shared, host-free), `src/cli`, `agents/shared` (skill and assets reused by agents), and `agents/<name>` (Pi extension, Claude Code plugin, Codex, opencode and Cursor integrations).
- Add `bun run build:agent <name>`: writes `dist/<name>/` from `agents/shared/`, then `agents/<name>/` on top, so an agent file at the same path replaces the shared one.
- Add Claude Code, Codex, opencode and Cursor integrations shipping the `dibs` skill, which shells out to the CLI.
- Breaking: rename pi-do to dibs: package `dibs`, folders `.dibs/` and `~/.dibs/`, env vars `DIBS_*`, todo.txt tags `dibsid:`/`dibsstart:`/`dibsdesc:`/`dibsparent:`/`dibsresult:`, `dibs://` links. An existing `.pi-do/` or `~/.pi-do/` is still used when the new folder is missing.
- Config is now `config.json` (JSONC) with a `$schema` pinned to the installed version (`schema.json`, plus `src/adapters/<name>/<name>.schema.json` per adapter) for editor autocomplete and validation.
- Add Things 3 adapter (macOS): each pi-do project syncs with a Things project of the same name; two-way sync of name, notes and completion via the Things URL scheme; `/todos connect things <token>` stores the auth token.
- Replace backends with adapters: the pi-do file store always holds tasks; Dex becomes an adapter with two-way `sync` (`"adapters": {"dex": {"sync": true}}`). `backend` config and `PI_DO_BACKEND` are removed.
- Default file backend stores todos in trusted projects at `.pi-do/` (or `.agents/pi-do/` if present): `config.jsonl`, `todos/lists.jsonl` index and `todos/<name>.todos.jsonl`, starting with a "Hello World" todo. Untrusted projects keep the temporary session file.
- Each JSONL line maps 1:1 to a todo.txt line; new `/todos import <path>` complements export (skips duplicate lines and `piid:`s).
- `~/.pi-do/` holds the global `config.jsonl` and `projects/projects.jsonl`, which tracks every project (`id`, `name`, `path`, `scope`, `created`). Projects are matched by the id in their local `config.jsonl`.
- `/todos scope project|global` moves a project's todos to or from `~/.pi-do/projects/<name>.<id>/`.
- `/todos migrate .pi-do|.agents/pi-do` moves the project store between folders. Trusted projects only.
- `--global` on export/import targets the global store.
- Temp and untrusted sessions use the same layout under `$TMPDIR/pi-do/<session-hash>/.pi-do/` and start empty; Hello World is added only on first install (no `~/.pi-do/` yet) or when a new permanent todos file is created.
- Breaking: `config.jsonl` (global < project < `PI_DO_*` env) replaces the `piDo` block in Pi `settings.json`. New env vars `PI_DO_SCOPE`, `PI_DO_HOME`.

## 0.1.0

- Extract the existing Dex task tool and panel into a standalone Pi package; behavior unchanged.
