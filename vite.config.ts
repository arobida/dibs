import { defineConfig } from 'vite-plus';

export default defineConfig({
  fmt: {},
  // plugins/claude-code needs types that Claude Code generates on each machine, so CI cannot check it; tsconfig.json leaves it out too.
  lint: {"ignorePatterns":["plugins/claude-code"],"jsPlugins":[{"name":"vite-plus","specifier":"vite-plus/oxlint-plugin"}],"rules":{"vite-plus/prefer-vite-plus-imports":"error"},"options":{"typeAware":true,"typeCheck":true}},
});
