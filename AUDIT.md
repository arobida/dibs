# dibs audit (2026-11-30)

> NOTE: status after this report. Commit 0296fd7 fixes finding #1: `settings()` refuses a project `file` outside the project (`packages/dibs/src/core/store.ts:103-106`). The same commit changes the code behind findings #3-#6, #8-#12, #14 and #15. Those findings have not been rechecked against it, so treat them as open until they are.

**What this repo does:** dibs is a shared task list for coding agents (Pi, Claude Code, Codex, opencode, Cursor) and humans. Tasks live in one JSONL file per project. Agents reach it through a CLI, an MCP server, or a Pi extension. Agents "claim" tasks (mark them as theirs) so two agents do not work on the same one. An optional adapter syncs tasks two ways with the Things 3 app on macOS.

**Load assumed:** one developer's machine, with several agent processes running at once against the same project file and the shared `~/.dibs` registry. Lists of tens to hundreds of tasks.

**How this was made:** Claude did a first pass. Codex (`codex exec`, read-only) then did a second, independent pass. Every Codex finding was checked before it went in here:
- **Reproduced:** a scratch script ran the real code and showed the failure.
- **Read:** traced in the source. Not run, because it needs a race between processes or a live Things app.

Baseline: `nub run test` passes (31 files, 185 tests). `tsc` passes.

## Must fix

1. **A cloned repo can make dibs write files outside the repo** (`packages/dibs/src/core/store.ts:L101-102`, `src/cli/index.ts:L44`). Source: Claude. Reproduced.
   - **What this is:** The CLI and MCP server treat a folder as "trusted" when it contains a `.dibs` folder. A trusted folder's `.dibs/config.json` is read, and its `file` key picks where the task store lives.
   - **Problem:** The repo itself decides that it is trusted. A repo that ships `{"file":"../outside.jsonl"}` makes `dibs create` write outside the repo: running `dibs create pwned` created `../outside.jsonl`. The same config can set `adapters.things.sync: true`, and then the next `todo_list` copies the tasks into the user's Things app.
   - **Fix:** In `settings()`, refuse a `file` from the project's own config when it resolves outside `root`. Keep allowing it from `DIBS_FILE` or `~/.dibs/config.json`, because the user wrote those.
   - **If we skip it:** Opening an untrusted clone with the dibs MCP server enabled lets that repo choose the files the agent writes, and lets it turn on Things sync.

2. **Any agent in the same folder can force-take another agent's task** (`src/cli/mcp.ts:L13`, `src/cli/index.ts:L45`, `src/core/tasks.ts:L45,L151`). Source: both. Reproduced.
   - **What this is:** `--force` takes over another session's claim. Only the session that created the task may force it. The check compares claims after it strips the trailing `:pid`.
   - **Problem:** The MCP claim is `<sessionId>:<pid>`, and `sessionId` defaults to the folder path. Two Claude Code sessions in one repo both become `/repo` once the pid is stripped, so each counts as the creator of the other's tasks. A claim from another pid printed `Started ... (forced)` over a live claim.
   - **Fix:** In `serveMcp`, use `process.env.DIBS_SESSION ?? randomUUID()` as the claim prefix. Keep the folder path for the temp-store hash.
   - **If we skip it:** The hijack guard does nothing in the main use case: several sessions in one repo.

3. **Sync undoes a local rename made while it was running** (`src/core/adapters/sync.ts:L43-47,L75`). Source: Codex. Read.
   - **What this is:** Sync stores a "base", the task as it was at the last sync. It uses the base to tell which side changed each field.
   - **Problem:** When sync pulls one field (say, a new description from Things), `put()` returns the whole current local record, and that record becomes the base. If another agent renamed the task during the sync, the new name lands in the base but is never sent to Things. On the next sync the local name equals the base and the remote name differs, so the old remote name is pulled back over the rename.
   - **Fix:** Update the base only for fields that were pushed or pulled: `link.base = { ...b, ...push, ...pulledAndAccepted }`. Do not use the full record that `put()` returns.
   - **If we skip it:** Edits made by agents vanish one sync later, with no error.

4. **A wrong Things token reverts local edits** (`src/core/adapters/things/index.ts:L40-44,L74-79`, `sync.ts:L74-78`). Source: both. Partly reproduced: `open -g "things:///update?id=nonexistent&auth-token=badtoken&title=x"` exits 0 on this Mac with Things 3 installed. The full sync loop was replayed only by Codex, with mocks.
   - **What this is:** Sync pushes to Things by opening a `things:///update?auth-token=...` URL.
   - **Problem:** `open -g <url>` exits 0 once macOS hands the URL over, whether or not Things applied it. If the token is wrong (`doctor` itself says it only checks the token's "shape"), Things changes nothing, but sync still sets the base to the local value. On the next sync the remote value differs from the base, so the old remote value is pulled back over the local edit.
   - **Fix:** After `open("update")`, call `read()` and return the fields that did not change. `Adapter.update` already returns "fields not applied", and sync keeps those pending. About five lines.
   - **If we skip it:** Users who mistype the token lose their dibs edits to stale Things data.

5. **Two processes on first use can split a project into two stores** (`src/core/store.ts:L91,L119-136`, `L43-50`). Source: Codex. Reproduced: 6 processes started together on a new global-scope project, 8 runs. Every run made 2-6 global stores (the expected number is 1) and up to 6 registry records. In 2 of 8 runs, `.dibs/config.json` ended up with **two `"id"` keys**, because `addId` also races.
   - **What this is:** A project's id is a random UUID, written to `.dibs/config.json` on first use. In global scope, the id is part of the store's folder name.
   - **Problem:** `settings()` makes a new random id whenever none is saved yet. Two agents that start together both get fresh ids. A writes its id. B's `storeFile()` sees that an id now exists and skips writing, but it keeps using its own stale id, so it registers a second project and creates a second global store. Later calls use A's id, and B's tasks are hidden.
   - **Fix:** In `storeFile()`, after writing or finding the id, read it back. If it differs from `s.id`, recompute settings before registering.
   - **If we skip it:** It happens every time several agents open a new global-scope project at once. Tasks then silently disappear from view, and the project's id depends on which duplicate key the JSON parser keeps (the last one).

6. **Registry and scope changes can wipe each other out** (`src/core/store.ts:L64-67,L121-136,L160-184`, `L147-157`). Source: Codex. Reproduced the scope part: two processes each created 40 tasks while a third switched scope to global, 4 runs. In 1 run, 2 tasks landed in the abandoned project store. In the other 3, the writers crashed with `ENOENT` on the lock file and 32-72 of the 120 creates failed. The registry lost-update and the `migrate` race were only read.
   - **What this is:** `~/.dibs/projects/projects.jsonl` lists every project. `scope` and `migrate` move a store between folders.
   - **Problem:** The registry is read, changed and rewritten with no lock (`saveRegistry`). When A rewrites it from an old snapshot, B's newly appended project disappears. A scope move takes the old store's lock, but an agent that already resolved the old path writes there after the move (`runFile` recreates the folder), so its task lands in an abandoned file. `migrate` renames the folder, active lock files included, with no lock at all.
   - **Fix:** Wrap every registry read-modify-write in `withLock(registryFile(), ...)`. In `scope` and `migrate`, take the lock on the store file, and in `runFile` check after locking that the store file's folder still exists. If it does not, fail instead of recreating it.
   - **If we skip it:** Moving scope while agents are active can quietly fork the task list.

## Should fix

7. **Import accepts broken blocker graphs** (`src/core/tasks.ts:L89-106`). Source: Codex. Reproduced.
   - **What this is:** `import` reads a todo.txt file. `dibsblocked:` sets blockers.
   - **Problem:** Importing `a blocked by b` and `b blocked by a` succeeds, so both are blocked forever. A missing blocker (`dibsblocked:zzz`) also imports, and `ready` lists that task as ready.
   - **Fix:** Next to the existing `checkParent` loop, call `checkBlockers(items, task.id, task.blocked_by)` for each new task.
   - **If we skip it:** One bad import file deadlocks tasks or releases tasks too early.

8. **Two `todo_link_add` calls on one file lose a link** (`src/core/store.ts:L202-218`). Source: Codex. Read.
   - **Problem:** Two agents adding handoff links to the same Markdown file both read the old text, and the last write wins. Both calls report success.
   - **Fix:** Wrap the read and write in `withLock(path, ...)`.
   - **If we skip it:** Handoff links silently go missing when agents work in parallel.

9. **MCP and Pi cannot clear a description** (`src/core/tools.ts:L18`). Source: Codex. Reproduced.
   - **Problem:** `toolArgs` drops `""` for every field except `human`. `todo_edit({id, description: ""})` fails with "needs at least one of …". With a name included, the rename succeeds and the old description stays.
   - **Fix:** Keep `""` for `description` when the action is `edit`: `k !== "human" && !(action === "edit" && k === "description")`.
   - **If we skip it:** Agents cannot remove a stale description. The CLI can.

10. **An unresolved `"me"` silently changes the request** (`src/core/tools.ts:L20`). Source: Codex. Reproduced.
    - **Problem:** When the GitHub user lookup fails, `todo_list({human:"me"})` becomes an unfiltered list, and `todo_edit({id, human:"me"})` *clears* the assignee. The CLI throws in this case.
    - **Fix:** `?? (() => { throw new Error('Cannot resolve "me": set DIBS_USER or git config github.user'); })()`, the same as the CLI.
    - **If we skip it:** An agent unassigns the user when it meant to assign them.

11. **`todo_list({ready: true, query})` ignores the query** (`src/core/tools.ts:L26`, `src/core/tasks.ts:L86`). Source: Codex. Reproduced.
    - **Problem:** The ready branch builds `["ready"]` and drops `--query`, so the result is every ready task.
    - **Fix:** Pass the `--query` flags for `ready` too, and reuse the `list` query filter inside `ready`.
    - **If we skip it:** Agents pick up unrelated work that they think matched their search.

12. **`nub run build:agent ..` deletes the repo** (`scripts/build-agent.ts:L5-7`). Source: Codex. Read (path math checked).
    - **Problem:** `plugins/..` exists, so the check passes. `join(root, "dist", "..")` is the repo root, and `rmSync` deletes it recursively.
    - **Fix:** `if (!/^[\w-]+$/.test(name)) throw ...` before the existence check.
    - **If we skip it:** One typo wipes the working tree. Uncommitted work and `.git` are both gone.

13. **The Pi `/todos connect things <token>` command takes the secret as typed text** (`plugins/pi/index.ts:L149-150`). Source: Claude. Read.
    - **Problem:** Everywhere else, the code says "never put the token in chat or a CLI argument" and uses a hidden prompt. This command puts the token on the agent's input line, which can end up in session history.
    - **Fix:** Delete the branch, and point users to `dibs init --connect`.
    - **If we skip it:** Tokens leak into Pi session logs.

14. **The tool descriptions are copied between MCP and Pi** (`src/cli/mcp.ts:L40-95`, `plugins/pi/index.ts:L112-140`). Source: Claude.
    - **Problem:** The same 8 tools and their descriptions are written twice, once in zod (MCP) and once in typebox (Pi). Each change has to be made in both places by hand.
    - **Fix:** Export the description strings from `core/tools.ts`, which both already import.
    - **If we skip it:** Agents on different hosts drift to different instructions.

15. **Three copies of the same y/N prompt** (`init-adapter.ts:L8-19`, `init-agent.ts:L14-23`, `init-connection.ts:L14-22`). Source: Claude.
    - **Fix:** Use one `ask(question)` helper in `util.ts`. Saves about 20 lines, and Ctrl-C handling lives in one place.

16. **The Things token regex is written 7 times** (`things/index.ts:L12,L28`, `doctor.ts:L63`×2, `init-connection.ts:L64,65,70`). Source: Claude.
    - **Fix:** Export `validToken(v): v is string` once.

## Nice to have

17. **`dibs wait --timeout` with a huge value returns at once** (`src/cli/index.ts:L105-107`). Source: Claude. Read.
    - **Problem:** A `setTimeout` longer than 2^31 ms (about 24.8 days) fires right away, so `--timeout 9999999` exits 2 immediately. MCP limits the timeout to 3600 seconds.
    - **Fix:** Reject values over 2147483 seconds. One line.

Dependencies: `nub audit` reports 2 moderate advisories (`glob` GHSA-3g3m-2fjr-6pw4, `minimatch` GHSA-g3hv-75wg-m249). Both come only through the dev-only `@earendil-works/pi-coding-agent` (via `@google/genai`). The published `@dibs.ai/dibs` depends only on `@modelcontextprotocol/sdk` and `zod`, so users are not affected. Not a finding.

E2E: the committed Rex results for 2026-11-30 (s1-s4 with Claude Code, s6 with Pi) all pass. Every scenario bans `--force`, so none of them covers #2.

Left out: one small item. When scope is switched back to project, the global store's `config.json` is deleted along with it.

## Codex vs Claude

- Both found #2 and #4.
- Only Codex found #3, #5-#12. All were confirmed. #7, #9, #10 and #11 were reproduced with scratch scripts. #3, #5, #6, #8 and #12 were confirmed by reading the code.
- Only Claude found #1 (the most serious item), #13-#17.
- Codex ranked #12 (build-agent) as Must fix. It is placed under Should fix here, because it needs a developer to type `..` by hand.
- Codex reported no dead or duplicate code. The duplicates in #14-#16 are real, but they are about tidiness, not correctness.

## Follow-up verification (2026-11-30)

This pass checked the items the first version listed as "not checked". All scripts ran in a scratch folder with a throwaway `DIBS_HOME`.

| Item | Method | Result |
|---|---|---|
| #4 Things update with a bad token | `open -g "things:///update?id=nonexistent&auth-token=badtoken&title=x"` on this Mac (Things 3 installed) | Exit 0. The adapter cannot tell a failed update from a successful one. Confirmed. |
| #5 first-use race | 6 processes start together on a new global-scope project, ×8 runs | 2-6 global stores per run (1 expected). Up to 6 registry records. Duplicate `"id"` keys in `config.json` in 2 of 8 runs. Worse than first reported. |
| #6 scope change during writes | 2 writers × 40 creates while a 3rd process runs `setScope("global")`, ×4 runs | 1 run: 2 tasks written to the abandoned store. 3 runs: writers crashed with `ENOENT` on the lock file, and 32-72 of 120 creates failed. Confirmed. |
| Dependency advisories | `nub audit` + `nub why` | 2 moderate (`glob`, `minimatch`), both only in a dev dependency (Pi SDK → `@google/genai`). The published package is not affected. |
| E2E scenarios | Read the committed Rex results for 2026-11-30 | s1-s4 (Claude Code) and s6 (Pi) pass. All of them ban `--force`, so #2 has no e2e coverage. |

Still open: a full Things sync against the live app (it would write to the user's Things data), the plugins inside their hosts, and the `migrate` and registry races from #6.

**Verdict:** Fix 1 and 2 first (trust and claims), then 3 and 4 (sync data loss).
**Lean:** about -40 lines possible, -0 dependencies.
**Not checked:** I did not re-run the e2e Rex scenarios; I only read their committed results from today. I did not run a full Things sync against the live app, because it would write to your real Things data. I did not run the Claude Code or opencode plugins inside their hosts. The `migrate` race and the registry lost-update in #6 were not stress-tested.
