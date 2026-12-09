# dibs agent rules

- Run tests with `nub run test`; run `nub run check` (typecheck plus tests) before committing. Pi loads `plugins/pi/index.ts` directly, but it imports core from `packages/dibs/lib/`, so run `nub run build` after editing `packages/dibs/src/` (`nub install` builds it once).
- When creating an implementation/action plan, split it into small tasks and delegate them to subagents on smaller models (e.g. Haiku/Sonnet) with low effort. You review and test their output before moving on.
- Load the `technical-writing` skill (`.agents/skills/technical-writing`) before writing or editing any docs (README, CONTRIBUTING, CHANGELOG, agent READMEs, SKILL.md).
