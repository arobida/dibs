import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initAgent, removeAgent } from "../src/core/init-agent.ts";
import { agentChecks } from "../src/core/agent-verification.ts";
import type { Ctx } from "../src/core/ctx.ts";
let ctx: Ctx;
beforeEach(() => {
	const root = mkdtempSync(join(tmpdir(), "dibs-rm-"));
	vi.stubEnv("HOME", root);
	ctx = { cwd: join(root, "project"), trusted: () => true, sessionId: () => "t", exec: vi.fn(async (cmd: string, args: string[]) => ({ code: 0, stdout: cmd === "codex" && args[1] === "list" ? "[]" : "", stderr: "" })) };
	mkdirSync(ctx.cwd);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
const configured = (agent: any) => agentChecks(ctx.cwd, agent).some(c => c.name === "agent-config" && /(?:present:|configured in)/.test(c.message));

test.each([["cursor", ".cursor/mcp.json", "mcpServers"], ["opencode", "opencode.json", "mcp"]] as const)("%s remove keeps other servers", async (agent, file, key) => {
	const path = join(ctx.cwd, file);
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, JSON.stringify({ theme: "x", [key]: { other: { command: "o" } } }));
	await initAgent(ctx, agent, { interactive: false, consent: true });
	expect(configured(agent)).toBe(true);
	const dry = await removeAgent(ctx, agent, { dryRun: true });
	expect(dry.status).toBe("pending");
	expect(configured(agent)).toBe(true);
	await removeAgent(ctx, agent, {});
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ theme: "x", [key]: { other: { command: "o" } } });
	expect(existsSync(join(ctx.cwd, agent === "cursor" ? ".cursor" : ".opencode", "skills/dibs"))).toBe(false);
	expect(configured(agent)).toBe(false);
});

test("command hosts run inverse commands; dry-run runs none", async () => {
	await removeAgent(ctx, "pi", { dryRun: true });
	expect(ctx.exec).not.toHaveBeenCalled();
	await removeAgent(ctx, "pi", {});
	await removeAgent(ctx, "claude-code", {});
	await removeAgent(ctx, "codex", {});
	expect(vi.mocked(ctx.exec).mock.calls.map(c => [c[0], ...c[1]].join(" "))).toEqual([
		"pi remove npm:@dibs.ai/pi", "claude plugin uninstall dibs@dibs", "claude plugin marketplace remove dibs", "codex mcp remove dibs",
	]);
});
