# Issues found by the UI panel and agent scenario tests

All eight issues are fixed. The most important one was that Claude Code agents typed Markdown task links by hand.

The tests ran on a local build of `0.1.9-dev.7`: the UI panel test in Pi, Claude Code and opencode, and scenarios s1 to s7 with all-Pi, all-Claude Code and all-opencode teams. Everything passed except s5 with Claude Code, which passes with the fixes below. Mixed teams were not tested, and most scenarios ran once per agent type. Reports are in `../dibs-dev/results/0.1.9-dev.7/`, next to the checkout.

Paths below are relative to `packages/dibs/test/e2e/` unless they start with `packages/`.

## Fixed

| Issue | Fix | Proof |
|---|---|---|
| opencode agents could not start: `scenario.lua` ran `dibs setup opencode` without the required `--yes`. | Pass `--yes`. | All seven opencode scenarios start and pass |
| `collect` could not read opencode transcripts, so every opencode run was reported as failed. | `opencode-log.mjs` reads the agent's session and its subagents' sessions. | The seven saved runs pass when regraded, and a new s5 run passes |
| `collect` crashed when an agent had no Pi log: an unmatched file pattern made `ls` list the current folder. | Match the file with a zsh glob; a missing log is a `FAIL` line and the other checks still run. | `runner-check.sh` covers it |
| Claude Code agents typed task links by hand, so s5 failed in 3 of 3 runs. The rule was only in the skill, which they did not load, and the scenario's session hook ran `@dibs.ai/dibs@latest`, which had no `prime` command. | `dibs prime`, `dibs --help` and the skill give the link rule, the scenario pins the hook to the build under test, and the s5 checks accept `dibs resolve` and `dibs link`. | s5 passes in 3 of 3 runs with `K_MODEL=claude L_MODEL=claude` |
| opencode kept `dibs mcp` processes running after a scenario, because its background service owns them. | `cmds.teardown` stops the ones started from that scenario's `bin/dibs`. | None are left after an opencode s5 run |
| The opencode log reader queried opencode's internal database. | It uses `opencode session list` and `opencode session export`, and fails when a session has no tool calls or an `execute` call has no call record. | `runner-check.sh` covers a changed format; the eight saved runs pass when regraded |
| The opencode log reader found dibs calls inside `execute` code with a regular expression. | It reads the calls opencode recorded in `metadata.toolCalls`. | `runner-check.sh` covers it |
| The scenario guide said tool calls come only from Pi session logs. | `multi-agent-scenarios.md` names all three sources. | None needed |

## Limits

- The Claude Code plugin's session hook runs `@dibs.ai/dibs@latest`. `latest` is 0.1.8, which has no `prime`, so users get the link rule at session start only after the next stable release.
- The s5 link check passes when B's link was requested from dibs. It does not prove that the pasted text is that output.
- Running `run-scenario.sh collect` by hand on an opencode run starts that folder's `dibs mcp` again, because `opencode session list` loads the folder. `run-all.sh` tears down after `collect`, so it leaves none.
