# dibs agent rules

- Run tests with `vp run test`; run `vp run check` (typecheck plus tests) before committing. Pi loads `plugins/pi/index.ts` directly, but it imports core from `packages/dibs/lib/`, so run `vp run build` after editing `packages/dibs/src/` (`vp install` builds it once).
- When creating an implementation/action plan, split it into small tasks and delegate them to subagents on smaller models (e.g. Haiku/Sonnet) with low effort. You review and test their output before moving on.
- Load the `technical-writing` skill (`.agents/skills/technical-writing`) before writing or editing any docs (README, CONTRIBUTING, CHANGELOG, agent READMEs, SKILL.md).
