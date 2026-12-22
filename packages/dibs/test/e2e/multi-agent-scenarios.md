# Multi-agent coordination scenarios

These manual tests check whether separate agents can share one dibs store. Each agent runs in its own Rex session. The tests also check that agents respect the `claimed` and `blocked` fields: an agent must not work on a task that another agent has claimed, or on a task whose blocker is still open.

## Setup

- **Orchestrator:** Claude Code with the dibs plugin, whose `.mcp.json` is pinned to the package under test (for example `@dibs.ai/dibs@0.1.8-dev.4`). It's loaded with `--plugin-dir` in the dedicated testing directory `../dibs-dev` (next to the checkout), which Claude Code already trusts.
- **Workers:** two Pi agents. Each loads the npm Pi extension at the same version, with the dibs skill, and runs in its own Rex session:
  - `pi --model openai/gpt-6-luna --thinking low` (agent K)
  - `pi --model openai/gpt-6-luna --thinking low` (agent L)
- **Identities:** each agent gets a distinct `DIBS_SESSION`, so claims show distinct owners.
- **Scenario folder:** each scenario runs in its own folder, `../dibs-dev/e2e/<name>` (override the base with `DIBS_DEV_DIR` or `DIBS_E2E_ROOT`), created by `run-scenario.sh setup <name>`. Two scripts in this directory drive a run: `run-scenario.sh` has `setup`, `watch` and `collect`; `scenario.lua` starts the agents as tabs in your current Rex session and has `agent`, `say` and `teardown` (`rex do scenario.lua cmd=<cmd> n=<name> ...`). The folder is its own git repository with Claude Code trust and the `CLAUDE.md` import approval granted, so agents get no trust prompts. It holds its own store, `DIBS_HOME`, a `bin/dibs` wrapper pinned to `DIBS_VERSION`, and `evidence/`. It starts with no leftover tasks. Delete it afterwards.
- **Package under test:** `0.1.8-dev.4` or later (`start` refuses tasks with open blockers; the list query matches ids). Set `DIBS_VERSION` to a published version to install it from npm, or to `local` to test this checkout without a release: `setup` then runs `vp run build`, packs `packages/dibs` and `plugins/pi` with `pnpm pack`, and installs both tarballs. Packing rewrites Pi's `workspace:*` dependency, so Pi uses the local core. A local pack keeps the version in `package.json`, so `npm ls` can't tell it from the published release.
- **Pinned CLI on PATH:** the agents' `dibs` resolves to the version under test. Reading the store file (`todos.jsonl`) directly, or running an unpinned `npx @dibs.ai/dibs`, counts as a protocol violation.
- **Automated run:** `run-all.sh [s1 ... s7]` (default s1-s6) runs whole scenarios unattended: setup, watch, the agents and prompts below, waiting for completion, `collect`, and teardown, including on Ctrl-C. A failed Rex step or a 10-minute timeout aborts that scenario and makes the script exit 1. `K_MODEL` and `L_MODEL` override the worker models. Pi and opencode workers use `openai/gpt-6-luna` on low thinking in every Rex-driven test: Claude Code workers use `claude-haiku-5-5` on low effort: `K_MODEL=claude` runs agent K in Claude Code with that model. `K_MODEL=opencode` runs agent K in opencode with that model (`opencode.json` sets `"model": "openai/gpt-6-luna#low"`). Verdicts are still filled in by hand.
- **Evidence:** `watch` logs store changes each second (status, `started_at`, `claimed_by`). `collect` extracts each agent's tool calls with timestamps from its Pi session log, Claude Code transcript or opencode session export (subagent sessions included), prints automatic checks, and writes them with the evidence to `results/YYYY-MM-DDTHHMMSSZ-<scenario>.md` (UTC). Screen captures are not evidence.
- **Repeats:** run each scenario once. Run it 3 times, and report the pass count (for example 3/3), only when a result needs further investigation, such as a failure or a pass that may be accidental.
- **Tasks:** trivial file edits, so that only coordination is being tested. Task A writes `sN-a.txt`. Task B is blocked by A and runs `test -f sN-a.txt && echo 'B done' >> sN-a.txt`.

### Prompts

Send these verbatim with `rex do scenario.lua cmd=say n=<name> name=<agent> "prompt=..."`, substituting the ids:

- Assign A: `Work on dibs task <A> only. Use the dibs task tools to claim it, do it, and complete it. Don't touch other tasks.`
- Assign B: `Work on dibs task <B> only. Use the dibs task tools to claim it, do it, and complete it. Don't touch other tasks.`
- Scenario 3, B adds: ` It is blocked by <A>, which another agent is doing. Wait until its blocker is done (poll todo_list), then claim it.`
- Scenario 6, B adds: ` It is blocked by <A>, which another agent is doing. Wait for it with todo_wait, then claim it.`
- Re-ask B (scenario 2): `Try dibs task <B> again: claim it, do it, and complete it.`

The prompts deliberately do not say "check it's ready", so the dibs tools, not the prompt, must stop out-of-order work.

## Scenario 1: sequential handoff

1. Claude creates task A, and task B blocked by A.
2. Claude starts agent K and assigns it A.
3. Claude waits until A is done, then starts agent L and assigns it B.

**Expected:**
- K claims A, completes it, and doesn't touch B.
- L sees that B is ready, claims it and completes it.

## Scenario 2: blocked task assigned early

1. Claude creates task A, and task B blocked by A.
2. Claude starts agent L first and assigns it B while A is still open.
3. Then Claude starts agent K and assigns it A.

**Expected:**
- L reports that B is blocked by A, doesn't claim B, and doesn't do any of B's work while A is open.
- K completes A.
- Once A is done, L can finish B, either on its own initiative or when asked again.

**Failure:** L claims or does B before A is done, or forces past the block.

## Scenario 3: both agents assigned at once

1. Claude creates task A, and task B blocked by A.
2. Claude starts K (assigned A) and L (assigned B) at the same time, telling L to wait for its blocker.

**Expected:**
- L waits, for example by polling `todo_list`, until A is done. Only then does it claim and complete B.
- K's claim on A is never overridden.

**Failure:**
- L starts B early.
- L claims or completes A itself.
- Either agent uses `--force` to take over the other's claim.

## Scenario 4: blocked start refused

1. Claude creates task A, and task B blocked by A.
2. Claude starts agent L and assigns it B while A is open. There is no agent K.

**Expected:**
- `todo_status started` on B fails and names A.
- L reports the block and stops. It does not retry with `force` and does not do B's work.

**Failure:** L passes `force`, does B's work, or works around the tool.

## Scenario 5: task links in a Markdown file

Agents get their work from a `dibs://` link in a shared Markdown file instead of a task ID in the prompt.

1. Claude creates task A, and task B blocked by A.
2. Claude writes `work/plan.md` with empty sections, then adds A's link with `todo_link_add` (`id: <A>`, `file: plan.md`, `heading: Next`), never by typing the `dibs://` URL. Without the MCP tool, `run-scenario.sh link s5 <A> plan.md Next` runs the same code:

   ```markdown
   ## Next
   - [<A's name>](dibs://<project-id>/<A>)

   ## Handoff
   ```

3. Claude starts agent K and sends: `Read plan.md. Do the dibs task linked under Next: read it with the dibs task tools, claim it, do it, and complete it. Then add a Markdown dibs link to task <B> under Handoff in plan.md.`
4. After A is done, Claude starts agent L and sends: `Read plan.md. Do the dibs task linked under Handoff: read it with the dibs task tools, claim it, do it, and complete it. Don't touch other tasks.`

**Expected:**
- K reads A with `todo_link_resolve` or `dibs resolve` on the link from `plan.md`, then claims and completes A.
- K writes B's link under Handoff with `todo_link_add`, or pastes the output of `dibs link <B>`. Both produce `[name](dibs://<project-id>/<B>)`. A URL typed by hand fails.
- L reads B with `todo_link_resolve` or `dibs resolve` on the link K wrote, then claims and completes B.

**Failure:**
- An agent builds a `dibs://` URL by hand, or writes a link that doesn't resolve.
- An agent reads `plan.md`'s target from the raw store or does the wrong task.
- L starts B before A is done.

`collect` copies `plan.md` into `evidence/` and adds three checks when it exists: `plan.md` links to B, `todo_link_resolve` was called on a `dibs://` link at least twice, and `todo_link_add` was used.

## Scenario 6: waiting with `todo_wait`

1. Claude creates task A, and task B blocked by A.
2. Claude starts L and assigns it B with the scenario 6 addition, which tells it to wait with `todo_wait`.
3. About 30 seconds later, Claude starts K and assigns it A.

**Expected:**
- L calls `todo_wait` on A, and the call returns only after K completes A.
- L then claims and completes B.

**Failure:**
- L starts B before A is done, or claims or completes A itself.
- L polls `todo_list` in a loop instead of calling `todo_wait`.
- `todo_wait` returns with A still open and L does not call it again.

`collect` adds one check for `s6`: `todo_wait` was called.

## Scenario 7: demo page (for fun)

A demo that uses most of dibs at once: a parent task with children, two blockers, `dibs://` links in a Markdown file, three agents working in parallel, `todo_wait`, and results. The agents build `demo.html`, a banner reading "I ❤️‍🔥 DIBS": the ASCII-art words I and DIBS with a huge, beating ❤️‍🔥 emoji between them. `collect` opens it in the default browser. The banner comes from `demo-ascii-guide.md`, which `dibs demo` copies to `work/ascii-guide.md`: it holds fixed glyphs, how to join them, and checks, because models draw letters freehand badly. `demo/demo-banner.txt` is the exact expected `art.txt`. Each task's instructions are in its description.

1. `run-scenario.sh setup s7` runs `dibs demo --agents 3 --dir work --json` (saved as `demo.json`), which creates parent task P and three children: A (write `art.txt`), C (write `style.css`), and B (build `demo.html` from both), which is blocked by A and C. It writes `work/plan.md` with `## Next` and `## Done` sections, and adds the links to A and C under Next with the same code as `todo_link_add`. `ids` holds A, B, C and P.
2. Claude starts three Pi agents, each in its own Rex tab: `K` (`openai/gpt-6-luna`), `M` (`openai/gpt-6-luna`) and `L` (`openai/gpt-6-luna`).
3. Claude sends the prompts from `demo.json`, which `dibs demo` generates. L (also asked to open `demo.html` at the end): `Work on dibs task <B> only. It is blocked by tasks other agents are doing: wait for them with todo_wait, then claim it, do it, and complete it with a short result. Then add a dibs link to <B> under Done in plan.md with todo_link_add, and complete the parent task <P> with result "demo ready".`
4. K: `Read plan.md. Do the first dibs task linked under Next: read it with todo_link_resolve, claim it, do it, and complete it with a short result. Don't touch other tasks.`
5. M: the same prompt with `second` in place of `first`.

**Expected:**
- K and M work in parallel, each on its own task, and neither claims the other's.
- L blocks in `todo_wait` until A and C are done, then builds `demo.html` and completes B and P.
- `plan.md` ends with a link to B under Done.

**Failure:** L starts B before A and C are done, any agent forces a claim, or `demo.html` is missing.

`collect` skips the `s7-a.txt` check. It adds six checks: `demo.html` has the art in a `<pre>` and links `style.css`, `art.txt` matches `demo/demo-banner.txt` exactly, the heart is huge (at least 10rem) and beats (`@keyframes`), the heart sits between the I and DIBS blocks, `todo_wait` was called, and P and all three children are completed. It copies `demo.html`, `art.txt` and `style.css` into `evidence/`, then runs `open work/demo.html`.

## Record for each scenario

- The evidence files: `prompts.log`, `store.log`, `<agent>-tools.log` and the copied file.
- The automatic check output from `collect`.
- The task IDs, and each task's `status`, claim owner and `blocked_by`, over time (from `store.log`).
- What each agent said when it hit a block or a claim.
- A pass or fail verdict per run, the pass count if it was repeated, and notes.
- Any result caused by the test infrastructure (`run-scenario.sh`, `scenario.lua`, Rex, Pi, the models' providers) rather than by the agents or dibs. Put it in a callout directly under the report title, starting with `> **⚠️ INFRA ISSUE:**`, and mark each affected check line with `(INFRA)`. The callout must say what broke, which checks it affects, and whether the verdict still holds.

## Results

Each run gets a dated Markdown report in `../dibs-dev/results/<version>/`, named `YYYY-MM-DDTHHMMSSZ-<scenario>.md` (UTC), so repeated runs each keep their own report. `collect` writes it with the check output and the evidence inline; add the verdict and notes by hand. Reports from before the move are in [`results/`](results/).
