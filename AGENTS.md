# dibs agent rules

- Generate the codebase summary with `nubx repomix --ignore "node_modules/**,nub.lock"`. `repomix` is not installed globally; always run it through `nubx`. Delete `repomix-output.xml` when done.
- Run tests with `nub run test`. Pi loads `plugins/pi/index.ts` directly, but it imports core from `packages/dibs/lib/`, so run `nub run build` after editing `packages/dibs/src/` (`nub install` builds it once).
- Commit with `wt step commit` (Worktrunk generates the message from the diff via your configured LLM in `~/.config/worktrunk/config.toml`); then `git push`. Do not hand-write commit messages.
- When creating an implementation/action plan, split it into small tasks and delegate them to subagents on smaller models (e.g. Haiku/Sonnet) with low or no thinking. You review and test their output before moving on.
- Load the `technical-writing` skill (`.agents/skills/technical-writing`) before writing or editing any docs (README, CONTRIBUTING, CHANGELOG, agent READMEs, SKILL.md).

<!-- gortex:communities:start -->

## Community Skills

| Area                                  | Description | Explore                                                |
| ------------------------------------- | ----------- | ------------------------------------------------------ |
| Types Claude Code Coreengineinterface | 335 symbols | `analyze(operation:"communities", id:"community-89")`  |
| Docs E                                | 161 symbols | `analyze(operation:"communities", id:"community-2")`   |
| Dibs Test 4 Dirs                      | 149 symbols | `analyze(operation:"communities", id:"community-10")`  |
| Src Core 5 Dirs                       | 145 symbols | `analyze(operation:"communities", id:"community-20")`  |
| Src Core 3 Dirs                       | 103 symbols | `analyze(operation:"communities", id:"community-22")`  |
| 2 Dirs                                | 76 symbols  | `analyze(operation:"communities", id:"community-107")` |
| Types Claude Code Eventname           | 73 symbols  | `analyze(operation:"communities", id:"community-87")`  |
| Types Claude Code Basehookinput       | 46 symbols  | `analyze(operation:"communities", id:"community-92")`  |
| Docs Escapehtml                       | 43 symbols  | `analyze(operation:"communities", id:"community-3")`   |
| Dibs Test 3 Dirs                      | 41 symbols  | `analyze(operation:"communities", id:"community-108")` |
| Src Core 2 Dirs                       | 39 symbols  | `analyze(operation:"communities", id:"community-15")`  |
| Types Claude Code Elements            | 36 symbols  | `analyze(operation:"communities", id:"community-79")`  |
| Dibs Withlock                         | 36 symbols  | `analyze(operation:"communities", id:"community-23")`  |
| Dibs Test 1 Dirs                      | 34 symbols  | `analyze(operation:"communities", id:"community-69")`  |
| Src Core 1 Dirs                       | 34 symbols  | `analyze(operation:"communities", id:"community-12")`  |
| Dibs Doctor                           | 30 symbols  | `analyze(operation:"communities", id:"community-13")`  |
| 1 Dirs Taskpanel                      | 30 symbols  | `analyze(operation:"communities", id:"community-111")` |
| Opencode Plugin                       | 27 symbols  | `analyze(operation:"communities", id:"community-106")` |
| Docs 1 Dirs Pluginstate               | 26 symbols  | `analyze(operation:"communities", id:"community-78")`  |
| Dibs Initconnection                   | 25 symbols  | `analyze(operation:"communities", id:"community-17")`  |

<!-- gortex:communities:end -->
