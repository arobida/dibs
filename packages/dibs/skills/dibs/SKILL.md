---
name: dibs
description: Use when tracking multi-step work, todos, or task lists in this project with the dibs CLI, including breaking a task into subtasks, checking what is unblocked, and marking work started or done.
---

# dibs

Track work as tasks with the `dibs` CLI. Use it for any multi-step job, so progress survives the session.

## When to use

- The request has several steps, or you are about to split work into subtasks.
- You need to know what is next, or what is blocked.
- You finish a unit of work and should record the result.

## Init and doctor

Run `dibs init` for empty durable storage, or `dibs init --from dex` for a one-time Dex import. Project-scope `dibs init` also checks the global `~/.dibs/` directory and creates it if missing. Before selecting `--adapter things` or `--adapter none`, ask the user whether to enable Things. Noninteractive init without `--yes` leaves the choice pending until you rerun with their answer; `--yes` without `--adapter` records `none`.

Ask for installation consent before `dibs init --agent <host> --install-agent` or `dibs setup <host> --yes` (without `--yes` it exits with an error). Supported hosts are `pi`, `claude-code`, `codex`, `opencode`, and `cursor`; use `--agent` when detection is unavailable. Pi and Claude setup changes user configuration; Codex changes user MCP configuration and a project skill. Cursor and OpenCode setup writes project skill/MCP files only.

For enabled Things, use `dibs init --connect` after consent. Have the user enter the token through hidden TTY input or set `DIBS_THINGS_TOKEN` privately. Never ask for secrets in chat or pass them as CLI arguments. The read probe does not sync or authenticate the token for writes.

Init runs doctor automatically, including the `global-home` check on `~/.dibs/`. Use `dibs doctor --json` for standalone read-only checks without external contacts, locks, or writes (the one command it runs is `git grep`, to find `dibs://` links). Init errors leave saved state intact; pending setup can exit 0, so inspect `globalHome`, `connection`, `agentSetup`, `doctor`, and their instructions in `init --json` output.

After reload/restart, inspect your tool inventory for the task tools that `dibs doctor` names in its `agent-runtime` check, without invoking task tools or syncing. Report missing tools as unverified setup. Configuration evidence and installed packages do not prove tools loaded in this session. See the [setup reference](https://github.com/arobida/dibs#init-and-doctor).

## Commands

```sh
dibs create "Write parser tests" --description "Cover empty input, nested blocks, and CRLF line endings"
dibs create "Wire CLI flag" --parent a1b2 --blocked-by c3d4,e5f6
dibs list --query parser
dibs ready
dibs start a1b2
dibs complete a1b2 --result "Parser tests added; 3 edge-case bugs fixed"
dibs edit a1b2 --description "Updated scope: include BOM handling"
dibs edit a1b2 --blocked-by c3d4
dibs list --human me   # tasks for you, the human
dibs import plan.txt
dibs export tasks.txt
dibs link a1b2
dibs resolve dibs://<project-id>/<task-id>   # a link from `dibs link`
dibs scope global --yes
dibs migrate .agents/dibs --yes
dibs sync
```

If Things sync is enabled in config, run `dibs sync` before reading tasks and after finishing work.

## Rules

- Under Claude Code, Codex and Pi, dibs detects the agent and records it as the creator of a task. Under any other agent, prefix every command with `DIBS_AGENT=<your agent name>` (e.g. `DIBS_AGENT=cursor dibs create ...`).
- If `dibs` is not on your PATH, run `npx -y @dibs.ai/dibs@latest` in its place (e.g. `npx -y @dibs.ai/dibs@latest list`).
- Given a `dibs://` link, read it with `todo_link_resolve` (or `dibs resolve`) first. Never take the task id out of the URL by hand.
- To wait for a task (e.g. a blocker) to complete, call `todo_wait` (or run `dibs wait <id>`) instead of polling `todo_list`; call it again if it times out with ids still open.
- To put a task link in a Markdown file, use `todo_link_add`, which writes it under the heading you name, or paste the output of `dibs link <id>`. Never type a `dibs://` URL yourself.
- Ids accept a unique prefix: `dibs start a1b` works when only one id starts with `a1b`.
- Set `--human` only when the user asks you to create a task for a person. Write it as a vague goal or decision, and leave `--human` unset on agent work.
- Keep the name short. Put details, context, and acceptance criteria in `--description`.
- Run `start` before you begin a task. A started task stays claimed until `complete`. `start` refuses a task in two cases. If it is blocked by open tasks, call `todo_wait` with the blocker ids (the error names them), then start the task again. If another session claimed it and you did not create it, report the claim and stop; do not use `--force`. `--force` overrides a claim or block only for the session that created the task.
- Run `dibs release <id> --yes` only when the user asks. It clears the claim, whoever holds it.
- A completed task cannot be started again. Create a follow-up task.
- Run `complete --result "..."` when the task is done. The result states what changed, in one line.
- `ready` lists unblocked work. Pick from it before starting anything else.
- When looking for work with `todo_list`, pass `open: true` to leave out completed tasks.
- `list` and `ready` print one line per task. Add `--json` for machine-readable output.
- `--global` uses this project's store under `~/.dibs/projects/` instead of the one in the project folder. Each project has its own global store, so do not use it to share tasks between projects.

## Trust and storage

- A project is the nearest folder, from the current folder upward, that has a `.dibs/` or `.agents/dibs/` folder. dibs works from any subfolder of the project.
- A project is trusted when `DIBS_TRUST=1` is set, or when it has such a folder.
- Trusted projects store tasks in the project. Untrusted projects use a temporary session store, which the CLI never writes into the repo.
- The CLI claim owner is `cli:` plus the first of `DIBS_SESSION`, `CODEX_THREAD_ID`, `CLAUDE_CODE_SESSION_ID` or the agent name. Subagents that share a session id share a claim.
- `DIBS_SESSION` also keys the temp store, which otherwise uses the current folder.
