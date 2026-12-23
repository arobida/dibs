# dibs agent rules

- Run tests with `vp run test`; run `vp run check` (typecheck, lint, then tests; lint warnings fail it) before committing. Pi loads `plugins/pi/index.ts` directly, but it imports core from `packages/dibs/lib/`, so run `vp run build` after editing `packages/dibs/src/` (`vp install` builds it once).
- Delegate a plan's work to subagents only where it splits into sizeable, independent pieces (unrelated modules, a wide multi-file investigation), and do the rest directly. Run them on smaller models (e.g. Haiku/Sonnet) with low effort, brief each one fully the first time, and review and test its output before moving on.
- Load the `technical-writing` skill (`.agents/skills/technical-writing`) before writing or editing any docs (README, CONTRIBUTING, CHANGELOG, agent READMEs, SKILL.md).
