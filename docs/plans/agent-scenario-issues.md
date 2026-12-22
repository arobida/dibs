# Issues found by the UI panel and agent scenario tests

Five issues are open and three are fixed. No open issue left a task incomplete or done in the wrong order; the most important one is that Claude Code agents skip the Markdown link tools.

The tests ran on a local build of `0.1.9-dev.7`: the UI panel test in Pi, Claude Code and opencode, and scenarios s1 to s7 with all-Pi, all-Claude Code and all-opencode teams. Everything passed except s5 with Claude Code. Mixed teams were not tested, and most scenarios ran once per agent type. Reports are in `../dibs-dev/results/0.1.9-dev.7/`, next to the checkout.

Paths below are relative to `packages/dibs/test/e2e/` unless they start with `packages/`. No issue has an owner yet.

## Open

| # | Issue | Evidence | Severity |
|---|---|---|---|
| 1 | Claude Code agents write task links by hand instead of calling `todo_link_add`. | s5 failed in 3 of 3 runs (`claude-haiku-5-5`, low effort) | Medium |
| 2 | opencode keeps `dibs mcp` processes running after a scenario ends. | Seven were left after seven scenarios | Medium |
| 3 | The opencode log reader depends on opencode's internal database layout. | `opencode-log.mjs` queries `session_v2`, `session_message` and `session_part` | Low |
| 4 | The opencode log reader finds dibs calls inside `execute` code with a regular expression. | `opencode-log.mjs` | Low |
| 5 | The scenario guide says tool calls come only from Pi session logs. | `multi-agent-scenarios.md:16` | Low |

### 1. Claude Code agents skip the link tools

In all three runs, agent K added the link to `plan.md` with the `Edit` tool. The link was correct and agent L completed its task, but two checks failed: `todo_link_add` was never called, and `todo_link_resolve` was called fewer than twice. In one run, neither agent used the dibs MCP tools for its task; both used the CLI.

The skill already says to use `todo_link_add` and never type a `dibs://` URL (`packages/dibs/skills/dibs/SKILL.md:57`). It also allows `dibs resolve` in place of `todo_link_resolve` (line 55), which the s5 check does not count.

To fix: decide whether the MCP tools are required. If they are, make the skill or the tool descriptions steer Claude Code to them. If the CLI is acceptable, make the check accept `dibs resolve`. A hand-written link should fail either way, because the skill forbids it.

Done when: s5 passes three times in a row with `K_MODEL=claude L_MODEL=claude`.

### 2. `dibs mcp` processes outlive opencode scenarios

The processes belong to opencode's background service (`opencode serve --service`), so closing the agent's tab does not stop them. They had to be stopped by hand.

To fix: make `cmds.teardown` in `scenario.lua` stop the `dibs mcp` processes started from that scenario's own `bin/dibs`, and no others.

Done when: no process with the scenario's path is left after an opencode run.

### 3. The log reader depends on opencode internals

The reader was tested with opencode 2.6.7. If an update renames a table, `collect` prints `FAIL: no opencode log for <agent>`. If only the content format changes, the log could be incomplete, and a check that looks for forbidden calls, such as `force`, could pass wrongly.

To fix: use a supported opencode transcript export if one exists; whether 2.6.7 has one was not established. Otherwise, make the reader fail when it finds a session but no tool calls.

### 4. Dibs calls inside `execute` are found by pattern

opencode calls MCP tools from JavaScript passed to its `execute` tool. The reader matches `todo_*(...)` in that code, so it can miss a call written in an unusual form, and it lists a call that the code contains but never ran.

To fix: read the calls from structured data if opencode stores them. If it does not, keep the pattern and add each missed form to `runner-check.sh`.

### 5. The scenario guide is out of date

To fix: state that `collect` reads Pi session logs, Claude Code transcripts and opencode's database, including subagent sessions.

## Fixed

| Issue | Fix | Proof |
|---|---|---|
| opencode agents could not start: `scenario.lua` ran `dibs setup opencode` without the required `--yes`. | Pass `--yes`. | All seven opencode scenarios start and pass |
| `collect` could not read opencode transcripts, so every opencode run was reported as failed. | `opencode-log.mjs` reads the agent's session and its subagents' sessions. | The seven saved runs pass when regraded, and a new s5 run passes |
| `collect` crashed when an agent had no Pi log: an unmatched file pattern made `ls` list the current folder. | Match the file with a zsh glob; a missing log is a `FAIL` line and the other checks still run. | `runner-check.sh` covers it |
