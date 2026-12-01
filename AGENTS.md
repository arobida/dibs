# dibs agent rules

- Generate the codebase summary with `nubx repomix --ignore "node_modules/**,nub.lock"`. `repomix` is not installed globally; always run it through `nubx`. Delete `repomix-output.xml` when done.
- Run tests with `nub run test`; run `nub run check` (typecheck plus tests) before committing. Pi loads `plugins/pi/index.ts` directly, but it imports core from `packages/dibs/lib/`, so run `nub run build` after editing `packages/dibs/src/` (`nub install` builds it once).
- Commit with `wt step commit` (Worktrunk generates the message from the diff via your configured LLM in `~/.config/worktrunk/config.toml`); then `git push`. Do not hand-write commit messages.
- When creating an implementation/action plan, split it into small tasks and delegate them to subagents on smaller models (e.g. Haiku/Sonnet) with low or no thinking. You review and test their output before moving on.
- Load the `technical-writing` skill (`.agents/skills/technical-writing`) before writing or editing any docs (README, CONTRIBUTING, CHANGELOG, agent READMEs, SKILL.md).

<!-- gortex:communities:start -->
## Community Skills

| Area | Description | Explore |
|------|-------------|---------|
| Types Claude Code Coreengineinterface | 342 symbols | `analyze(operation:"communities", id:"community-97")` |
| Docs E | 161 symbols | `analyze(operation:"communities", id:"community-2")` |
| Dibs Test 5 Dirs | 144 symbols | `analyze(operation:"communities", id:"community-10")` |
| Src Core 4 Dirs | 135 symbols | `analyze(operation:"communities", id:"community-21")` |
| Dibs Test 2 Dirs | 129 symbols | `analyze(operation:"communities", id:"community-23")` |
| 2 Dirs Taskpanel | 88 symbols | `analyze(operation:"communities", id:"community-116")` |
| Types Claude Code Eventname | 72 symbols | `analyze(operation:"communities", id:"community-95")` |
| Dibs Initagent | 52 symbols | `analyze(operation:"communities", id:"community-16")` |
| Src Core 1 Dirs | 52 symbols | `analyze(operation:"communities", id:"community-12")` |
| Types Claude Code Basehookinput | 46 symbols | `analyze(operation:"communities", id:"community-104")` |
| Dibs Test 3 Dirs | 44 symbols | `analyze(operation:"communities", id:"community-113")` |
| Docs Escapehtml | 41 symbols | `analyze(operation:"communities", id:"community-3")` |
| Types Claude Code Elements | 36 symbols | `analyze(operation:"communities", id:"community-89")` |
| Dibs Doctor | 34 symbols | `analyze(operation:"communities", id:"community-14")` |
| Dibs Initconnection | 33 symbols | `analyze(operation:"communities", id:"community-18")` |
| Src Core 2 Dirs Addlink | 31 symbols | `analyze(operation:"communities", id:"community-19")` |
| 2 Dirs Setup | 29 symbols | `analyze(operation:"communities", id:"community-112")` |
| Docs 1 Dirs Get | 28 symbols | `analyze(operation:"communities", id:"community-4")` |
| 1 Dirs Create | 26 symbols | `analyze(operation:"communities", id:"community-11")` |
| Dibs Runfile | 26 symbols | `analyze(operation:"communities", id:"community-24")` |

<!-- gortex:communities:end -->
