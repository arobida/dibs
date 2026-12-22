# Plan: fix the 2026-12-22 audit findings

Status: all ten tasks are done. From the final check, only the sync with the real Things app is left. [The audit](../audits/2026-12-22-repo-audit.md#still-open-after-the-fixes) lists the small issues that remain. Ten tasks in five waves fix all 20 findings in [the audit](../audits/2026-12-22-repo-audit.md), plus three of the six smaller items it left out. Finding numbers below are the audit's. Per AGENTS.md, each task goes to a Haiku or Sonnet subagent with low effort; the lead reviews and tests the output before the next wave.

One choice needs the owner's answer first. The plan uses the default unless told otherwise.

| Question | Default | Alternative |
|---|---|---|
| Finding 2: what may HTTP clients do? | Refuse `todo_status` over HTTP unless `DIBS_SESSION` is set. List, create, edit, link and wait keep working. | Give each HTTP client its own session. This is a larger change, because the server is stateless today. |

## Decisions

**Claims (findings 1, 2, 3, 8)**

- **Release comes before the new claim owner.** `dibs release <id> --yes` clears the claim, whoever holds it, and leaves `started_at` alone. Core gets `releaseTask(file, ref)` in `tasks.ts`. `SKILL.md` tells agents to run it only when the user asks. It ships before finding 1, because per-session owners leave more claims behind.
- **CLI claim owner.** `cliOwner()` in `identity.ts` returns `cli:` plus the first one set of `DIBS_SESSION`, `CODEX_THREAD_ID`, `CLAUDE_CODE_SESSION_ID` and `agentName()`. The CLI and `doctor` both call it. The temp store key does not change. Subagents that share one Claude Code session id still share a claim.
- **HTTP sessions.** The `session` line in `mcp.ts` moves inside `createServer()`. A stdio server still has one session. Each HTTP request gets its own, so one client no longer counts as another's creator. When `DIBS_SESSION` is set, all clients share that owner by choice, and `todo_status` is allowed.
- **Finished tasks stay finished.** `startTask` throws `already completed` even with `--force`. Follow-up work gets a new task.

**Store and registry (findings 6, 7, 9, 10, 13, 16)**

- **No lock when nothing changes.** `storeFile` skips the registry lock when the local config has the id and the registry has that id at this path. Otherwise it takes the lock and checks again, as it does now.
- **Registration is best effort.** If creating `~/.dibs` or registering fails with `EACCES`, `EPERM` or `EROFS`, the command continues with `registered: false`. `link` then fails with a clear message, because the link could not be resolved later. Other errors still stop the command.
- **`doctor` stays read-only.** It checks the registry folder with `accessSync(W_OK)`, which reports `EPERM` correctly inside the Codex sandbox. The result is a warning.
- **One lock order: sync, task, registry.** `setScope` and `migrate` take the `sync/things.jsonl` lock before the task lock, as `sync` does. `setScope` creates `sync/` before it lists the folders to move, so the folder always moves along. `sync` throws under its lock if the todos file is gone, before it reads or writes links.
- **Links read this copy first.** `resolveLink(url, ctx)` uses the current project's store when its id matches the link. It does not fall back to another copy: a task missing here is reported as not found here. `doctor` passes `ctx` too, and the lookup never creates files.

**Files the user owns (findings 4, 5, 15)**

- **Skill removal.** `removeAgent` deletes `SKILL.md` only when it equals the shipped file, then removes the folder only when it is empty. A skill from an older dibs version does not match, so it stays, and the message names the path to delete by hand.
- **Agent config.** If the file is a symlink, or `JSON.parse` rejects it but `parseJsonc` accepts it, setup and removal leave it alone, return `pending` and print the entry to add or delete. Otherwise the rewrite keeps the file's permissions.
- **Markdown links.** `addLink` ignores headings inside backtick and tilde fences. It writes a temp file beside the real target (after `realpath`), keeps the permissions and renames it.

**Formats and output (findings 11, 12, 14, 18, 19, 20)**

- **Unknown fields: read yes, write no.** `readTasks` accepts unknown fields. `saveTasks` throws `unknown field <name>: written by a newer dibs, upgrade to change this store` before it writes. `putTask` and imports stay strict. This reverses the read check in `test/extension.test.ts:351`, which the task updates.
- **Export drops links it cannot keep.** `exportTodos` leaves out parent and blocker tags that point at tasks missing from the export. It returns them in a new `dropped` list, which the CLI and Pi print.
- **Link labels.** `link` escapes `\`, `[` and `]`. `resolveLink` reads only the `dibs://` part at the end.
- **Unblocked tasks.** `waitUnblocked` is already deleted. The reply ends with `; unblocked <id> "<name>"` when there are any. `--json` adds `unblocked`, a list of ids. The text goes last because the Claude Code and opencode panels parse the first `task <id> "` in a reply.
- **`open: true` for `todo_list`.** It returns only tasks that are not completed. The default does not change.
- **Blank ids.** `findId` throws on a blank id, which covers every caller.

**Process**

- **Branch.** `git switch -c fix/audit-2026-12` from `refactor/arktype-hono`, because `mcp.ts` was rewritten there. Subagents work in the repo folder.
- **Tests go in one new file per task**, and the subagent sees the test fail before it writes the fix. When a planned change breaks an existing test, the subagent reports it, and the lead approves the edit.
- **Subagents run only their own test file.** Other tasks in the same wave leave the tree half-finished, so the lead runs the full suite after the wave.

## Tasks

Paths are relative to `packages/dibs/src` unless they start with `plugins/` or `test/`.

| # | Findings | Task | Files | Model | Done when |
|---|---|---|---|---|---|
| 1 | 10, 13, first-run race | Skip the lock when nothing changes, make registration best effort, register through `saveRegistry`, create the registry with `wx` and accept `EEXIST`, add the `doctor` check. | `core/store.ts` (`storeFile`), `core/registry.ts`, `core/doctor.ts` | Sonnet | `test/registry.test.ts`: `list` works with a read-only `DIBS_HOME`, for a registered and a new project; `doctor` warns there; a cut-off last registry line no longer breaks the next two commands. |
| 2 | 3, 8, 12, 17, 18, 20 | Add `release`, refuse to start finished tasks, drop dangling export links, reject `mcp --global`, show unblocked tasks, reject blank ids. | `core/tasks.ts`, `core/format.ts`, `cli/index.ts`, `cli/help.ts`, `plugins/pi/index.ts` (export) | Sonnet | `test/task-actions.test.ts`: a task created by an ended MCP session and claimed by a dead CLI session can be released, then started; `release` without `--yes` fails; `start` on a finished task changes nothing; an export with an unexportable parent imports cleanly and lists the dropped link; `mcp --global` exits 1; `complete` shows the unblocked id in text and JSON; `blocked_by: [""]` is an error. |
| 3 | 4, 5 | Protect the user's skill and config files. | `core/init-agent.ts` | Sonnet | `test/agent-files.test.ts`: removal keeps a custom `SKILL.md` and an extra file; the shipped skill is removed; a config with comments and a symlinked config stay byte-for-byte the same in setup and removal; mode `0644` stays `0644`. |
| 4 | 6, 7, 16 | Delete `store.ts:151`, add the sync lock to `setScope` and `migrate`, add the todos check to `sync`, build the dry-run preview before `storeFile`. | `core/store.ts` (`setScope`, `migrate`), `core/adapters/sync.ts` | Sonnet | `test/scope-safety.test.ts`: `notes.md` survives a move to global and back; a move during a fake sync leaves one remote copy after the next sync; project to global to project works twice in a row; `scope global --dry-run` in a new project creates no files. |
| 5 | 9, 14, 15 | Resolve links in this copy first, escape labels, skip fences, write Markdown safely, refuse links for unregistered stores. | `core/links.ts`, `core/tools.ts` (`resolve`), `cli/index.ts` (`resolve`), `core/doctor.ts` (`linkChecks`) | Sonnet | `test/links.test.ts`: with two copies of one project id, each resolves its own task; `Fix [auth] bug` resolves from its own link; a link lands after a fence that contains `# comment`; file mode and symlink survive `addLink`. |
| 6 | 2 | Move `session` into `createServer()` and guard `todo_status` over HTTP. | `cli/mcp.ts` | Haiku | `test/mcp-http.test.ts`: `todo_status` over HTTP is an error that names `DIBS_SESSION`; with it set, the call works; two clients cannot force each other's tasks; stdio is unchanged. |
| 7 | 11 | Accept unknown fields on read, refuse them on write, report them in `doctor` as a warning. | `core/todo.ts`, `core/tasks.ts` (`readTasks`, `saveTasks`), `core/doctor.ts` (`tasks`) | Sonnet | `test/unknown-fields.test.ts`: `list` works; `create` fails with the upgrade message and leaves the file unchanged. |
| 8 | 19 | Add `open` to `todo_list` in both schemas, the shared description and the empty-result sentence. | `core/tools.ts`, `cli/mcp.ts`, `plugins/pi/index.ts` | Haiku | `test/list-open.test.ts`: `open: true` hides completed tasks; no argument returns all. Contract snapshot shows only this change. |
| 9 | 1 | Add `cliOwner()` and use it in the CLI and `doctor`. | `core/identity.ts`, `cli/index.ts`, `core/doctor.ts` | Haiku | `test/cli-owner.test.ts`: two `CODEX_THREAD_ID` values cannot start the same task, and neither can two `CLAUDE_CODE_SESSION_ID` values; the same id can start and then complete; `DIBS_SESSION` wins. |
| 10 | docs | Load `technical-writing`. README: claim owner order, `release`, `mcp` without `--global`, HTTP limits, `open`, and the `git grep` that `doctor` runs. `SKILL.md`: when to use `release`, prefer `open: true`. `CLAUDE.md`: arktype, not zod. CHANGELOG: one entry per behavior change, with `mcp --global` and HTTP `todo_status` marked as breaking. | `README.md`, `packages/dibs/skills/dibs/SKILL.md`, `CLAUDE.md`, `CHANGELOG.md` | Sonnet | The lead checks every named behavior against the code; no em or en dashes. |

## Order

Tasks that edit the same file never run at the same time.

1. **Wave 1, in parallel:** 1 (`store.ts`, `registry.ts`, `doctor.ts`), 2 (`tasks.ts`, `format.ts`, `cli/`, Pi), 3 (`init-agent.ts`).
2. **Wave 2, in parallel:** 4 (`store.ts`, `sync.ts`), 5 (`links.ts`, `tools.ts`, `cli/index.ts`, `doctor.ts`), 6 (`mcp.ts`).
3. **Wave 3, in parallel:** 7 (`todo.ts`, `tasks.ts`, `doctor.ts`), 8 (`tools.ts`, `mcp.ts`, Pi).
4. **Wave 4:** 9 (`identity.ts`, `cli/index.ts`, `doctor.ts`).
5. **Wave 5:** 10.

After each wave, the lead reads every diff and runs `vp run build && vp run check`. The baseline is 260 passing tests. The lead commits a wave only after the owner approves.

The data-loss fixes (4, 5 and 6) land in tasks 3 and 4. To ship those early, stop after wave 2 and release.

**Final check.** The lead repeats the audit's reproductions against the built `lib/`, including `dibs list` inside `codex sandbox` with `workspace-write`. Then the lead syncs once with the real Things app during a `scope` move and runs `ponytail-review` on the branch diff.

## Skipped

- **UTC dates near midnight.** Dates are consistently UTC, and changing them would change existing data.
- **Date mix-up on export.** It needs a completed task without a completion date, which dibs never writes itself.
- **Old end-to-end reports in git** (96 files). They are historical records, so deleting them is the owner's call.

## Risks

- **Claims made before the upgrade** belong to `cli:codex` or `cli:claude-code`, so the new per-session owner cannot complete them. `dibs release` frees them. The CHANGELOG entry must say so.
- **A resumed agent session may get a new id.** It then cannot complete its old claim without `release`. Task 9 does not test this, because it depends on Codex and Claude Code.
- **`mcp --global` in an existing agent config stops the server from starting.** The error names the flag. Before, tasks silently went to the wrong store.
- **An older dibs cannot write to a store with newer fields.** This protects the data, but only versions with this fix can read such a store.
- **An unregistered project cannot make links.** This affects a new project whose first commands all run inside a sandbox. Any `dibs` command outside the sandbox registers it.
