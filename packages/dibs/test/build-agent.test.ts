import { expect, test } from "vite-plus/test";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "../../../scripts/build-agent.ts";

test("plugin files override shared skills; unknown plugin throws", () => {
	const r = mkdtempSync(join(tmpdir(), "ba-"));
	mkdirSync(join(r, "packages/dibs/skills"), { recursive: true });
	mkdirSync(join(r, "plugins/x/skills"), { recursive: true });
	writeFileSync(join(r, "packages/dibs/skills/a.md"), "sa");
	writeFileSync(join(r, "packages/dibs/skills/b.md"), "sb");
	writeFileSync(join(r, "plugins/x/skills/b.md"), "xb");
	build("x", r);
	expect(readFileSync(join(r, "dist/x/skills/a.md"), "utf8")).toBe("sa");
	expect(readFileSync(join(r, "dist/x/skills/b.md"), "utf8")).toBe("xb");
	expect(() => build("nope", r)).toThrow();
	expect(() => build("..", r)).toThrow();
	expect(readFileSync(join(r, "plugins/x/skills/b.md"), "utf8")).toBe("xb");
});

test("the Claude Code marketplace source holds the hooks, MCP server and shared skill", () => {
	const root = resolve(import.meta.dirname, "../../..");
	const [plugin] = JSON.parse(readFileSync(join(root, ".claude-plugin/marketplace.json"), "utf8")).plugins;
	const source = join(root, plugin.source);
	expect(JSON.parse(readFileSync(join(source, "hooks/hooks.json"), "utf8")).modules).toEqual(["./register.tsx"]);
	expect(JSON.parse(readFileSync(join(source, ".mcp.json"), "utf8")).mcpServers.dibs).toBeTruthy();
	expect(readFileSync(join(source, "skills/dibs/SKILL.md"), "utf8")).toBe(readFileSync(join(root, "packages/dibs/skills/dibs/SKILL.md"), "utf8"));
	const out = mkdtempSync(join(tmpdir(), "ba-"));
	build("claude-code", root, out);
	expect(lstatSync(join(out, "skills")).isSymbolicLink()).toBe(false);
});

test("the Codex marketplace source holds a real copy of the shared skill, because Codex drops symlinks", () => {
	const root = resolve(import.meta.dirname, "../../..");
	const [plugin] = JSON.parse(readFileSync(join(root, ".agents/plugins/marketplace.json"), "utf8")).plugins;
	const source = join(root, plugin.source.path), skill = join(source, "skills/dibs/SKILL.md");
	expect(JSON.parse(readFileSync(join(source, "plugin.json"), "utf8")).name).toBe("dibs");
	for (const path of [join(source, "skills"), join(source, "skills/dibs"), skill]) expect(lstatSync(path).isSymbolicLink()).toBe(false);
	// Differs? Run: cp packages/dibs/skills/dibs/SKILL.md plugins/codex/skills/dibs/SKILL.md
	expect(readFileSync(skill, "utf8")).toBe(readFileSync(join(root, "packages/dibs/skills/dibs/SKILL.md"), "utf8"));
});
