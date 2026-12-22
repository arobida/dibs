# Repo audit, 2026-12-22

**Verdict:** not healthy yet for several agents at once. Fix 4, 5 and 6 first (they delete user data), then 3, 1 and 2 (claims).

Audited commit: `7c8c07a` on `refactor/arktype-hono`. Fixes are planned in [the fix plan](../plans/2026-12-22-audit-fixes.md).

**Status on 2026-12-22:** all 20 findings are fixed on `fix/audit-2026-12`. Each finding has a status line; the rest of its text describes the audited commit. [Still open](#still-open-after-the-fixes) lists the small issues that remain.

**What this repo does:** dibs is one shared task list for coding agents. Each project keeps its tasks in a JSONL file (one JSON object per line). Agents use it through a CLI, an MCP server (a tool server that agents call) or a Pi extension. It can also sync tasks for people with the Things 3 app.

**Load assumed:** one person, one machine, 2 to 5 agents at once, with several git worktrees or copies of the same repo. "Ran it" = I reproduced it in a scratch folder.

## Must fix

### 1. Two sessions of the same agent share one claim

Where: `packages/dibs/src/cli/index.ts:41`

- **What this is:** `start` claims a task so that no other agent takes it.
- **Problem:** without DIBS_SESSION, the claim uses only the agent name. Two Codex sessions both started one task, and both were told "claimed by this session". The README documents this and doctor warns, but the skill never tells agents. Ran it.
- **Fix:** before the agent name, try CODEX_THREAD_ID, then CLAUDE_CODE_SESSION_ID. Do 3 first: this makes leftover claims more common.
- **If we skip it:** two agents do the same work.
- **Status:** fixed in `d02a472`. Subagents that share a session id still share a claim.

### 2. All HTTP clients share one claim

Where: `packages/dibs/src/cli/mcp.ts:17-18`

- **What this is:** `dibs mcp --http` serves many agents from one process.
- **Problem:** the claim id is made once per process. Clients A and B both started the same task. Each also counts as the other's creator, so --force works. Ran it.
- **Fix:** refuse to start or complete tasks over HTTP until each client has its own session id. The client name is not enough, because clients choose it themselves.
- **If we skip it:** claims protect nothing in HTTP mode.
- **Status:** fixed in `0b6d518`. `todo_status` is refused over HTTP unless the server has `DIBS_SESSION`; all its clients then share that owner.

### 3. A dead agent's claim can last forever

Where: `packages/dibs/src/core/tasks.ts:44,196-200`

- **What this is:** a CLI claim stays until the task is completed or forced.
- **Problem:** only the session that created the task may force it. An MCP session created a task and ended, then a CLI agent claimed it and died. Another session could not start, complete or force it. Ran it.
- **Fix:** add `dibs release <id> --yes` for people to use.
- **If we skip it:** stuck tasks need a faked session name or a hand edit of the file.
- **Status:** fixed in `771a613`.

### 4. Removing setup deletes a skill the user wrote

Where: `packages/dibs/src/core/init-agent.ts:129-130`

- **What this is:** `dibs setup cursor --remove` undoes setup.
- **Problem:** setup keeps an existing custom skill, but remove deletes the whole folder. My custom SKILL.md and an extra notes file were both gone. Ran it.
- **Fix:** delete SKILL.md only if it matches the one we ship. Then remove the folder only if it is empty.
- **If we skip it:** users lose their own files.
- **Status:** fixed in `771a613`.

### 5. Setup damages the user's config file

Where: `packages/dibs/src/core/init-agent.ts:86-94,135-142`

- **What this is:** setup adds dibs to opencode.json or Cursor's mcp.json.
- **Problem:** it rewrites the file. Comments vanish, permissions become 0600, and a symlink (a pointer to another file) becomes a plain file. Ran it with opencode.
- **Fix:** if the file has comments or is a symlink, leave it and print the entry to paste. Otherwise keep its permissions. Do the same in remove.
- **If we skip it:** comments are lost and dotfile setups break without a warning.
- **Status:** fixed in `771a613`.

### 6. Moving back to project scope deletes other files

Where: `packages/dibs/src/core/store.ts:151`

- **What this is:** `dibs scope project` moves the store from ~/.dibs into the project.
- **Problem:** it copies only todos/ and sync/, then deletes the whole old folder. A notes.md I put there was gone. config.json there goes too. Ran it.
- **Fix:** delete that line. The line above already removes what was copied.
- **If we skip it:** settings or files kept there are lost.
- **Status:** fixed in `0b6d518`.

### 7. Moving the store during a sync creates duplicates

Where: `packages/dibs/src/core/store.ts:142-152`

- **What this is:** sync keeps a file that links each task to its Things to-do.
- **Problem:** the move locks the tasks but not that link file. A move during a sync lost the links, and the next sync made a second copy. Ran it with a fake adapter.
- **Fix:** take the sync lock first, then the task lock, in setScope and migrate.
- **If we skip it:** duplicate to-dos in Things, cleaned up by hand.
- **Status:** fixed in `0b6d518`. Tested with a fake adapter and with the real Things app: moves in both directions during a sync left one copy.

### 8. `start` accepts a finished task

Where: `packages/dibs/src/core/tasks.ts:207-225`

- **What this is:** `start` marks a task as being worked on.
- **Problem:** on a completed task it answers "Started" and stores a claim. Ran it.
- **Fix:** in startTask, throw "already completed" when task.completed is true.
- **If we skip it:** an agent with an old id does finished work again.
- **Status:** fixed in `771a613`.

### 9. Task links open the wrong copy of a repo

Where: `packages/dibs/src/core/links.ts:51-55, store.ts:90`

- **What this is:** a dibs:// link holds a project id, and a registry maps it to a folder.
- **Problem:** worktrees share the id in the committed config.json, but each has its own tasks. The last copy used wins. A good link gave "Task not found" (ran it). If both copies have that task, you silently get the other copy's state (from the code).
- **Fix:** if the current project has the link's id, read its store first.
- **If we skip it:** links fail or show old state when you use worktrees.
- **Status:** fixed in `0b6d518`.

### 10. The CLI fails in Codex's sandbox

Where: `packages/dibs/src/core/store.ts:84`

- **What this is:** every command locks the project registry in ~/.dibs.
- **Problem:** that needs write access, even for `list`. Codex's workspace-write sandbox blocked it with EPERM. With a read-only home, doctor still said all was fine. Ran it.
- **Fix:** read first. Lock only if the id or registry record must change, then check again under the lock. Make doctor test that the registry folder is writable.
- **If we skip it:** the CLI does not work in a default sandbox of a supported agent.
- **Status:** fixed in `771a613`. Checked in the real Codex sandbox. `dibs init` works there too.

## Should fix

### 11. One new field locks out older versions

Where: `packages/dibs/src/core/todo.ts:30`

- **What this is:** every task is checked for unknown fields when it is read.
- **Problem:** one unknown field makes the whole store unreadable. This is on purpose and tested, but the plugin runs @latest next to an older installed CLI. Ran it.
- **Fix:** allow reads with unknown fields, refuse writes, and say "upgrade dibs".
- **If we skip it:** the next new field stops every older dibs on that project.
- **Status:** fixed in `63928c8`. Such a store can be read but not changed.

### 12. An export can fail to import

Where: `packages/dibs/src/core/tasks.ts:91-96,133`

- **What this is:** export and import copy tasks through a todo.txt file.
- **Problem:** a parent whose name cannot be exported is skipped, but its child still points to it. Import then rejects the whole file. Ran it.
- **Fix:** leave out links to skipped tasks, and list each dropped link in the output.
- **If we skip it:** a backup may not restore.
- **Status:** fixed in `771a613`.

### 13. A half-written line can break every project

Where: `packages/dibs/src/core/store.ts:89`

- **What this is:** new projects are appended to one shared registry file.
- **Problem:** after a crash in mid-write, the next append joins the broken line. Then commands fail with "Invalid JSON". Rare. Ran it with a line I cut short.
- **Fix:** add the record to the list and call saveRegistry, which replaces the file safely.
- **If we skip it:** one bad crash needs a hand repair.
- **Status:** fixed in `771a613`.

### 14. Task names with ] break links

Where: `packages/dibs/src/core/links.ts:20,49`

- **What this is:** `dibs link` prints a Markdown link, and `dibs resolve` reads it.
- **Problem:** for "Fix [auth] bug", resolve rejects the link that dibs made. Ran it.
- **Fix:** match only the dibs:// part at the end. Escape brackets when making a link.
- **If we skip it:** agents cannot open links to such tasks.
- **Status:** fixed in `0b6d518`.

### 15. Adding a link can damage a document

Where: `packages/dibs/src/core/links.ts:28-41`

- **What this is:** todo_link_add puts a task link under a heading.
- **Problem:** a "# comment" in a code block counts as a heading, so the link landed inside the code (ran it). The file is also overwritten in place, so a full disk can cut it short (from the code).
- **Fix:** skip code blocks. Write a temp file with the same permissions, then rename it.
- **If we skip it:** broken code samples in plans and READMEs.
- **Status:** fixed in `0b6d518`.

### 16. A dry run writes files

Where: `packages/dibs/src/core/store.ts:131`

- **What this is:** `scope --dry-run` should only show what would happen.
- **Problem:** in a new project it created the config, the task file and a registry record. Ran it.
- **Fix:** build the preview before calling storeFile.
- **If we skip it:** people cannot trust the preview.
- **Status:** fixed in `0b6d518`.

### 17. `dibs mcp --global` does nothing

Where: `packages/dibs/src/cli/index.ts:64,228`

- **What this is:** --global should use the store under ~/.dibs.
- **Problem:** the flag is accepted, but the server uses the normal store. Ran it.
- **Fix:** remove "global" from the flags allowed for mcp, so it gives an error.
- **If we skip it:** tasks go to the wrong store without a warning.
- **Status:** fixed in `771a613`.

### 18. "Unblocked" results never reach anyone

Where: `packages/dibs/src/core/tasks.ts:230-233,244,300-309`

- **What this is:** completing a task works out which tasks can now start.
- **Problem:** the reply text and --json both leave it out. Only a test calls waitUnblocked. No release tag contains it yet.
- **Fix:** print the unblocked ids in formatResult. Delete waitUnblocked unless you plan to use it soon.
- **If we skip it:** we maintain a feature nobody can see.
- **Status:** fixed in `771a613`. `waitUnblocked` was already gone.

### 19. todo_list sends the full history

Where: `packages/dibs/src/core/tools.ts:70-74`

- **What this is:** the tool agents use to read tasks.
- **Problem:** it returns every task with all its text. In a test with 1,000 tasks of about 600 characters, that was 742 KB. Finished tasks are never archived.
- **Fix:** add an open-only option and recommend it in the tool text. Keep the default, because agents also search old tasks.
- **If we skip it:** long-lived projects fill the agent's context.
- **Status:** fixed in `63928c8`. The option is `open: true`.

## Nice to have

### 20. An empty id can match a task

Where: `packages/dibs/src/core/tasks.ts:52-56`

- **What this is:** ids can be shortened to a unique prefix.
- **Problem:** an empty id matches everything. With one task in the store, blocked_by [""] blocked the new task on it. Ran it.
- **Fix:** throw in findId when the id is blank.
- **If we skip it:** an odd, rare wrong blocker.
- **Status:** fixed in `771a613`. One gap remains in the CLI: see A below.

**Left out:** 6 smaller ones. 96 old e2e reports in git (7,665 lines); UTC dates near midnight; a first-run registry race (0 losses in 25 tries); a date mix-up when exporting hand-edited tasks; doctor runs `git grep` though the README says it runs no commands; CLAUDE.md still says zod.

**Status of these 6:** three are fixed: the first-run race (`771a613`), and the doctor and zod texts in the README and CLAUDE.md. The e2e reports, the UTC dates and the export date mix-up are unchanged; the plan says why under "Skipped".

## Still open after the fixes

Found while fixing and reviewing the 20 findings. None loses stored tasks. "Ran it" has the same meaning as above.

### Small issues

- **A. A blank blocker is ignored.** `dibs create X --blocked-by ""` creates the task with no blocker and no warning. The agent tools do reject a blank id. Ran it. Fix: reject a blank value on `create` only, because `edit --blocked-by ""` clears the blockers on purpose. **Fixed 2026-12-22.**
- **B. Export hides unknown fields.** Exporting a store written by a newer dibs leaves its unknown fields out of the todo.txt file without a warning. The store keeps them. Ran it. Fix: name the fields on stderr, as for dropped links. **Fixed 2026-12-22.**
- **C. A scope preview can be too hopeful.** With a read-only `~/.dibs`, `scope global --dry-run` shows a plan for an unregistered project, but `--yes` then refuses. Ran it. Fix: check in the preview that the registry is writable. **Fixed 2026-12-22.**
- **D. A leftover lock blocks a scope move.** If a crash leaves a `.lock` file in the target's `todos/` or `sync/` folder, `scope` stops with "already exists" until someone deletes it. Ran it. Fix: ignore `.lock` files whose process is gone. **Fixed 2026-12-22.**
- **E. A dex import can fail with nothing to add.** On a store with unknown fields, `init --from dex` gives the upgrade error even when every task is already there. From the code. Fix: check only when there are tasks to add. **Fixed 2026-12-22.**
- **F. First runs with a read-only `~/.dibs` can clash.** Without the registry lock, two first commands at the same moment can briefly use different project ids. From the code, marked `shortcut:` in `store.ts`. **Fixed 2026-12-22.**

### Nice to have

- **G. `dibs list --open`.** Only the MCP and Pi tools can hide completed tasks; the CLI cannot. **Fixed 2026-12-22.**
- **H. Clearer `link` error.** It says to run dibs "outside the sandbox" even when `~/.dibs` is read-only for another reason. **Fixed 2026-12-22.**
- **I. A lock per adapter.** Scope moves lock only the Things link file. A second sync adapter would need its own lock there. **Fixed 2026-12-22:** scope moves lock the link file of every adapter in `syncAdapters`, and the type checker rejects an adapter that is not listed there. Things is still the only one.
- **J. Two missing tests.** The first-run registry race, and `list` still returning tasks when sync fails. **Added 2026-12-22.**

### Not tested

- A resumed Codex or Claude Code session. **Checked 2026-12-22:** `claude -p --resume` and `codex exec resume` both keep the session id (`CLAUDE_CODE_SESSION_ID`, `CODEX_THREAD_ID`), so a resumed session still owns its claims. The interactive `claude --resume`, `/resume` and `codex resume` keep it too. A forked session (`claude --fork-session`, `codex fork`) gets a new id, so it needs `dibs release` to take over the original's task.
- File permissions on Windows. **Checked 2026-12-22** on a GitHub Windows runner: the Things token and other files under the user's home folder are open only to that user, SYSTEM and Administrators. Windows ignores the `0600` mode, so a project outside the home folder takes its folder's permissions: on `D:\`, every local user could read its tasks. The test suite does not pass on Windows (91 tests fail in 25 of 50 files); the causes were not worked through, and CI has no Windows job.

## What the Codex review changed

**Added:** 4, 6 and 16, plus the in-place write in 15. I reproduced 4, 6 and 16.

**Moved up:** 7 and 9 are now Must fix.

**Moved down:** 11, now Should fix.

**New fixes:** 11, 12, 14 and 19. My first versions lost data or broke history searches.

**Dropped:** "`ready` ignores open subtasks" (a parent can be started before its children) and my broad "delete dead files" item.

**Rejected:**

- "`--global` in an untrusted folder loses its identity": it is refused (`store.ts:35`), and I ran it.
- "deleting the unblocked code breaks users": it is not in any release tag.
- Moving 1 and 10 down: both hit normal use with several agents.
- Moving 13 up: it needs a crash in the middle of one short write.

**Lean:** about -10 lines, -0 dependencies possible.

**Not checked:** Things 3 itself, the opencode and Claude Code panels on screen, the release scripts beyond reading them, Windows and Linux.
