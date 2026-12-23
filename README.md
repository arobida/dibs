# dibs

dibs is a task store that several coding agents share. Pi, Claude Code, Codex, opencode and Cursor read and write the same JSONL file per project, so a task one agent creates shows up in the others. Agents reach the store through the `dibs` CLI, an MCP server (`dibs mcp`), or the Pi extension, and the optional Things 3 adapter syncs it with Things.

## Quick start

dibs needs [Node.js](https://nodejs.org) 20 or later. Install the CLI globally, initialize your project, and connect your agent:

```sh
npm i -g @dibs.ai/dibs
dibs init -y
dibs setup <pi|claude-code|codex|opencode|cursor> --yes
```

You can also run the CLI without installing it:

```sh
npx -y @dibs.ai/dibs@latest init
npx -y @dibs.ai/dibs@latest create "Write tests"
npx -y @dibs.ai/dibs@latest list
```

The CLI works from any folder. Outside an initialized project it uses a temp store keyed on the current folder, so tasks persist across calls there; `init` creates a durable store in the project and keeps existing tasks.

`dibs setup --list` shows which agents are configured. [Init and doctor](#init-and-doctor) covers consent, connection, and verification. Each agent gets:

| Agent | What it gets | Setup |
|---|---|---|
| Pi | `dibs` skill, task tools, `/todos` command, task panel | [plugins/pi](plugins/pi/README.md) |
| Claude Code | `dibs` skill, MCP tools, session hook, task panel | [plugins/claude-code](plugins/claude-code/README.md) |
| Codex | `dibs` skill, MCP tools | [plugins/codex](plugins/codex/README.md) |
| opencode | `dibs` skill, MCP tools, task panel (added to `cli.json` by hand) | [plugins/opencode](plugins/opencode/README.md) |
| Cursor | `dibs` skill, MCP tools | [plugins/cursor](plugins/cursor/README.md) |

Pi loads dibs as a library. Other agents run `dibs mcp` when installed globally, or `npx -y @dibs.ai/dibs@latest mcp` otherwise.

## CLI

```sh
dibs --help
dibs create --help
```

Root help lists commands in one screen. `dibs <command> --help` shows that command's options and Examples. Agents should pass `dibs init -y` or `--json` so init never prompts.

| Command | Effect |
|---|---|
| `init [-y\|--yes] [--from dex] [--adapter things\|none] [--connect] [--install-agent] [--demo] [--dry-run]` | Initialize durable storage and guide optional setup (see [Init and doctor](#init-and-doctor)); `-y` accepts non-interactive defaults and disables Things unless configured; `--from dex` imports Dex tasks once |
| `setup [pi\|claude-code\|codex\|opencode\|cursor] [--list] [--remove] [--yes] [--dry-run]` | List agent setup status (`--list`), configure a coding agent and run doctor, or remove that setup (`--remove`); `--yes` is required to write |
| `demo [--agents 1\|3] [--dir path] [--dry-run]` | Set up the I ❤️‍🔥 DIBS demo (see [Try the demo](#try-the-demo)) |
| `doctor [--agent <host>]` | Read-only installation and storage checks; warnings exit 0, errors exit 1 |
| `list [--open] [--query q] [--human u\|me]` | List tasks; `--open` leaves out completed ones |
| `ready [--human u\|me]` | List open tasks that are unclaimed and have no open blockers |
| `create [<name>] [--name n] [--description d] [--parent id] [--blocked-by a,b] [--human u] [--idempotency-key k]` | Create a task; `--name` matches the positional; the same `--idempotency-key` returns the existing task |
| `start [<id>] [--id id] [--force]`, `complete [<id>] [--id id] [--result r] [--force]` | Change status (see [Start and complete rules](#start-and-complete-rules)); `complete` names the tasks it unblocked (`unblocked` ids with `--json`) |
| `release [<id>] [--id id] --yes` | Clear a task's claim, whoever holds it, such as one left by an ended session; the task stays started |
| `edit [<id>] [--id id] [--name n] [--description d] [--blocked-by a,b] [--human u]` | Edit a task; `--human ""` clears the human |
| `import [<file>\|--stdin\|-]`, `export [file]` | Read or write todo.txt; `--stdin` or `-` imports from a pipe; export never overwrites a file, and lists the parent and blocker links it left out because their task is not in the export (`dropped` with `--json`) |
| `sync [--dry-run]` | Sync with the adapters enabled in config; an adapter that another process is syncing prints `skipped` and is not waited for |
| `wait [<id...>] [--id id] [--timeout s]` | Block until the tasks complete (default 600 s); exit 2 if any are still open; `--json` includes `elapsed_seconds` |
| `link [<id>] [--id id]`, `resolve [<url>] [--target url]` | Make or follow a `dibs://<project-id>/<task-id>` link; `resolve` also accepts the `[name](dibs://...)` Markdown that `link` prints |
| `panel [current\|project\|completed] [--mine a,b]` | Print the task panel |
| `prime [--hook-json]` | Print the workflow rule and up to 10 ready tasks for an agent's session context; prints nothing in an untrusted folder; `--hook-json` wraps the text for a Claude Code SessionStart hook |
| `mcp [--http [port]]` | Serve the task tools over MCP: stdio, or HTTP on `127.0.0.1` at `/mcp` (default port 7531); does not take `--global` |
| `task <list\|ready\|create\|start\|complete\|edit\|wait> …` | Alias for the flat task verbs (MCP tools use `todo_*` names) |
| `scope [project\|global] [--target …] [--yes] [--dry-run]`, `migrate [.dibs\|.agents/dibs] [--target …] [--yes] [--dry-run]` | Move the store (see [Storage](#storage)); only `.dibs` / `.agents/dibs` for migrate; `--yes` applies, `--dry-run` previews |
| `-v, --version`, `-h, --help` | Print the version, root command list, or per-command help with Examples |

To tie code or docs to a task, put the link in a one-line comment with a reason: `// @ref dibs://<project-id>/<task-id> - waits on the retry fix`. `dibs doctor` scans git-tracked files for `dibs://` links and warns about any link whose project or task is gone, whose project moved, or whose task is completed. A link resolves in the current copy of the project (such as a git worktree) when it has the link's project id, and otherwise in the registered project.

Every command except `mcp` takes `--global` (use this project's store under `~/.dibs/projects/`), and every command except `mcp` and `prime` takes `--json`. Mutation commands (`create`, `start`, `complete`, `release`, `edit`, `link`, and others) emit stable JSON objects when `--json` is set, so agents can chain with `jq` instead of parsing prose. `--agent <host>` selects the host for init setup and doctor checks without changing `DIBS_AGENT` creator identity. Ids accept a unique prefix: `start a1b` works when only one id starts with `a1b`.

The CLI finds the project by walking up from the current directory to the nearest folder that holds a `.dibs/` or `.agents/dibs/` folder, so commands work from any subfolder. The home folder and `~/.dibs` never count. That folder is the project for trust, the store, the project name and registration. `DIBS_TRUST=1` trusts the current directory without such a folder. An untrusted directory gets the temp store.

| Variable | Effect |
|---|---|
| `DIBS_AGENT` | Names the agent that creates or completes a task (`created_by`, `completed_by`) |
| `DIBS_USER` | Sets your GitHub user; otherwise `git config github.user` or `gh` supplies it |
| `DIBS_TRUST=1` | Trusts the current directory |
| `DIBS_SESSION` | Names the CLI claim owner (`cli:<id>`, ahead of the agent's session id), lets `todo_status` work over HTTP, and keys the temp store, which otherwise uses the current folder |
| `DIBS_SCOPE`, `DIBS_FILE` | Override `scope` and `file` from config |
| `DIBS_HOME` | Moves `~/.dibs` |
| `DIBS_NO_POSTINSTALL` | Skips creating `~/.dibs` during package `postinstall` when set |

### Start and complete rules

- `start` and `complete` refuse a task that another live session claimed or that has open blockers. `--force` overrides both, but only for the session that created the task; anyone may force a task with no recorded creator session.
- `start` refuses a completed task, even with `--force`. Create a new task for follow-up work.
- Repeating `start` or `complete` under the same claim changes nothing. `complete --force` updates the result of a completed task.

### Claims

`start` claims the task for the CLI session as `cli:` followed by the first of `DIBS_SESSION`, `CODEX_THREAD_ID`, `CLAUDE_CODE_SESSION_ID` or the agent name (`DIBS_AGENT`, else the detected agent, else `cli`). Subagents that share a session id share a claim. A CLI claim lasts until `complete`, `release` or a permitted `--force`, even after the CLI exits. `ready` hides tasks with a live claim. Pi and MCP claims last while their process lives.

MCP and Pi `todo_list` take `open: true` to return only tasks that are not completed. Over HTTP, `todo_status` is refused unless the server was started with `DIBS_SESSION`, and then all clients share that claim owner; the other tools work without it.

## Init and doctor

`init` creates `~/.dibs/` if it is missing (see [Storage](#storage)), creates an empty durable store, and keeps existing tasks. `--from dex` runs the [one-time import](#dex-import).

In a TTY, `init` asks whether to enable Things with a yes/no prompt that defaults to no. Without a TTY, it instructs the agent to ask the user, then rerun `dibs init --adapter things` or `dibs init --adapter none`. An existing adapter choice is retained unless explicitly changed.

For enabled Things, use `dibs init --connect` to consent to connection setup. Choosing `--adapter things` also consents to that setup. A TTY can request hidden token input; without a TTY, set `DIBS_THINGS_TOKEN` privately before rerunning. Never put tokens in chat or CLI arguments. See [Things connection](packages/dibs/src/core/adapters/things/README.md#connect).

The connection probe calls only the adapter's `.list()` through `osascript`. It never syncs, creates, or updates tasks. macOS may show a real Automation permission prompt. A valid token shape and successful read do not authenticate the token for writes. Enabled Things without credentials remains pending.

`--agent pi|claude-code|codex|opencode|cursor` overrides host detection. Detection recognizes `PI_CODING_AGENT=true` or `AI_AGENT=pi`, `CLAUDECODE`, and `CODEX_THREAD_ID`, then an exact supported host name in `DIBS_AGENT`. Other hosts need an explicit selection; detection is not universal.

Ask the user before passing `--install-agent`: the flag records prior consent. Without it, interactive installation asks for consent with a default of no; noninteractive setup remains pending. Installation scope is:

- Pi and Claude Code: user configuration through their installation commands.
- Codex: user MCP configuration plus a project skill. Setup inspects `codex mcp list --json` and runs `codex mcp add` only when `dibs` is absent.
- Cursor and opencode: project skill and MCP files only, with no native panel installed by `init`.

Existing skill files and conflicting configuration or server entries are preserved, not overwritten. Setup and `setup <agent> --remove` leave a Cursor or opencode MCP config that is a symlink, or has comments or trailing commas, unchanged, and print the entry to add or delete by hand. Removal also keeps a skill file that differs from the shipped one, including one from an older dibs version, and names it. Review pending instructions for manual action. Reload Pi or restart the selected host after setup.

`init` owns installation and external connection operations, then runs [`doctor`](packages/dibs/src/core/doctor.ts). Standalone `dibs doctor` runs one command (`git grep`, in a trusted project, to find `dibs://` links), contacts no adapters, acquires no write locks, and writes no files. It checks Node version, global `~/.dibs/` readiness (`global-home`), storage, registry, identity, bounded agent configuration evidence, and enabled Things credential shape. Missing or incomplete `~/.dibs/` reports an error for durable scopes (`project`, `global`) and a warning for `temp` or explicit-file stores, or when the folder cannot be written. It also warns when the registry folder is not writable and when the store has fields from a newer dibs. Warnings exit 0; errors exit 1.

Saved storage is not rolled back when connection, agent setup, or verification fails; `init` exits 1 for those errors. Pending setup can exit 0. `init --json` emits one JSON document with `globalHome` (`{ dir, created }`), `connection`, `agentSetup`, and `doctor` results plus pending instructions. JSON mode does not prompt; inspect these results rather than treating exit 0 as completed setup.

Configuration evidence does not prove package installation or tools loaded in the current session. The agent must inspect its available tool inventory for the task tools that `dibs doctor` names in its `agent-runtime` check, without invoking task tools or syncing. Standalone doctor cannot prove runtime registration; see [`agent-verification.ts`](packages/dibs/src/core/agent-verification.ts).

Doctor warns when CLI ownership falls back to a shared name, which happens when `DIBS_SESSION`, `CODEX_THREAD_ID` and `CLAUDE_CODE_SESSION_ID` are all unset. Set a distinct `DIBS_SESSION` per agent session and reuse it across that session's CLI calls. This guidance does not change how [claims](#claims) work.

## Try the demo

`dibs demo` builds a small web page, "I ❤️‍🔥 DIBS", with your agent. It creates a throwaway folder with four linked tasks, a `plan.md` and an ASCII-art guide, then prints a prompt. Start your agent in that folder with dibs installed, paste the prompt, and the agent opens `demo.html` when done. `--agents 3` prints three prompts for three parallel agent sessions; `--dir` picks the (empty or new) folder. `dibs init` offers the demo, and `init --demo` runs it without asking.

## Tasks

Each task is one JSON object per line:

| Field | Value |
|---|---|
| `id`, `name`, `completed`, `started_at` | Always present |
| `priority` | A-Z |
| `created`, `completed_date` | YYYY-MM-DD |
| `description`, `result` | Free text |
| `parent` | Id of the parent task |
| `blocked_by` | Ids of tasks that must complete first; never synced to adapters |
| `claimed_by` | Owner of a started task: `cli:<name>` for the CLI, `<session>:<pid>` for Pi and MCP; never synced or exported |
| `created_by` | Agent name, or `@user` for a human |
| `completed_by` | Agent name that completed the task, in the same form as `created_by` |
| `human` | GitHub username of the person a task is for (a goal or decision); unset on agent work |

`+projects`, `@contexts` and other `key:value` tags stay in `name`. The schema is `Task` in [`packages/dibs/src/core/todo.ts`](packages/dibs/src/core/todo.ts).

Export writes each task as a [todo.txt](https://github.com/todotxt/todo.txt) line, carrying the dibs fields as `dibsid:`, `dibsstart:`, `dibsdesc:`, `dibsparent:`, `dibsresult:`, `dibsby:`, `dibsdone:`, `dibshuman:` and `dibsblocked:` tags. Import reads those tags back and skips `dibsid:`s already in the store. Export does not overwrite an existing file.

A store with fields this version does not know, written by a newer dibs, can be read but not changed; upgrade dibs to change it.

## Storage

| Scope | Todos file |
|---|---|
| `project` (default for trusted projects) | `.dibs/todos/<project>.todos.jsonl`, or under `.agents/dibs/` if that folder exists |
| `global` | `~/.dibs/projects/<project>.<id>/todos/<project>.todos.jsonl` |
| `temp` (and untrusted projects) | The same layout under `$TMPDIR/dibs/<session-hash>/.dibs/`, keyed on the current folder unless `DIBS_SESSION` is set; the OS may remove it |

`<project>` is the name of the project folder (see [CLI](#cli)). Without explicit `init`, on first use dibs creates the store folder with a `config.json` and a todos file. A permanent store starts with a `Hello World` task, and so does a temp store on the run that creates `~/.dibs/`; other temp stores start empty.

`~/.dibs/` (`DIBS_HOME`) holds the global `config.json` and the project registry (`projects/projects.jsonl`) for both `project` and `global` scopes. Installing `@dibs.ai/dibs` creates it when absent and leaves existing files alone (`DIBS_NO_POSTINSTALL=1` skips this); `dibs init` also creates it.

The project's `config.json` holds its id and its settings, and stays in the project in both scopes. The id keys the project's record in `~/.dibs/projects/projects.jsonl` (`id`, `name`, `path`, `scope`, `created`). Only `global` scope creates a folder under `~/.dibs/projects/`.

When `~/.dibs/` cannot be written, as inside some sandboxes, commands on a project store still work, but a new or moved project is not registered: `link` and `scope` fail until a dibs command runs where `~/.dibs/` is writable.

`scope project|global` moves the `todos/` and `sync/` folders between the project and `~/.dibs/projects/<name>.<id>/`; other files stay where they are. `migrate .dibs|.agents/dibs` moves the whole project store folder and rejects any other target. Both run only in trusted projects, refuse to overwrite existing data, preview with `--dry-run` without creating files, and require `--yes` on the CLI to apply. A sync that finds the store moved stops with an error; run it again.

## Configuration

`config.json` is JSONC, so comments and trailing commas are allowed. dibs reads `~/.dibs/config.json`, then the project's `config.json`, then the environment; each later source overrides the earlier one.

```json
{"adapters": {"things": {"sync": true}}, "scope": "project"}
```

| Key | Value |
|---|---|
| `adapters` | Options for `things`: `sync` (boolean) and `human` (`"me"`, the default, or a GitHub username; only tasks with that `human` sync, and tasks with no human stay local) |
| `scope` | `project` (default), `global` or `temp`; read only from the global config or `DIBS_SCOPE` |
| `file` | An explicit todos file that overrides `scope`; `~/` expands, and relative paths resolve from the working directory |

Each `config.json` that dibs writes starts with a `$schema` URL pinned to the dibs version that wrote it, so editors check every option; reads never rewrite it. The schema is [`packages/dibs/schema.json`](packages/dibs/schema.json), and Things options are in [`things.schema.json`](packages/dibs/src/core/adapters/things/things.schema.json).

Changing `scope` or `file` selects a different store without moving tasks; use export and import to carry them over. Invalid config raises an error.

## Dex import

Run `dibs init --from dex` to copy Dex tasks into a durable dibs store once. The importer in [`packages/dibs/src/core/imports/dex.ts`](packages/dibs/src/core/imports/dex.ts) only reads Dex through `dex list --all --json`; it does not write to Dex.

The `dex` CLI must be on `PATH`. Configure Dex with `.dex/config.toml` in the current folder or an ancestor, or with `$XDG_CONFIG_HOME/dex/dex.toml` (default: `~/.config/dex/dex.toml`). The importer refuses temporary Dex storage.

The import preserves task IDs, names, descriptions, parents, blockers, started/completed state, results, and creation/completion dates. Dex's numeric priority is ignored. Invalid records, missing relationship targets, and parent or blocker cycles cause an error.

Existing IDs are skipped, preserving local edits. If `sync/dex.jsonl` contains legacy links, the importer uses them to map Dex IDs and relationships to local IDs. Repeating the import adds only missing tasks.

Legacy `adapters.dex` configuration is still accepted, but enabling its `sync` setting reports an actionable error directing you to this import. Remove the Dex adapter setting after importing. See [`packages/dibs/test/dex-init.test.ts`](packages/dibs/test/dex-init.test.ts) for import and initialization checks.

## Adapters

The Things 3 adapter syncs your human tasks both ways with Things; agent tasks never appear there. Todoist is not implemented. Pi and the MCP server sync every enabled adapter before each task list and after each change; the CLI syncs only on `dibs sync`. When another process is already syncing an adapter, the new run skips it instead of waiting. Each README covers connecting, synced fields and limits:

- [Things 3](packages/dibs/src/core/adapters/things/README.md)

## Documentation

- Agent setup: [Pi](plugins/pi/README.md), [Claude Code](plugins/claude-code/README.md), [Codex](plugins/codex/README.md), [opencode](plugins/opencode/README.md), [Cursor](plugins/cursor/README.md)
- The skill agents follow: [`packages/dibs/skills/dibs/SKILL.md`](packages/dibs/skills/dibs/SKILL.md)
- Adapters: [Things 3](packages/dibs/src/core/adapters/things/README.md)
- Release notes: [CHANGELOG.md](CHANGELOG.md)
- Development, project structure and releases: [CONTRIBUTING.md](CONTRIBUTING.md)

dibs is MIT licensed.
