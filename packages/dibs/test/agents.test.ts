import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { initAgent } from "../src/core/init-agent.ts";
import { agentChecks, agentHosts } from "../src/core/agent-verification.ts";
import type { Ctx } from "../src/core/ctx.ts";

let root: string;
let ctx: Ctx;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "dibs-agents-"));
	for (const key of ["HOME", "PI_CODING_AGENT_DIR", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "XDG_CONFIG_HOME"]) vi.stubEnv(key, "");
	vi.stubEnv("HOME", root); vi.stubEnv("PATH", join(root, "nobin"));
	ctx = { cwd: join(root, "project"), trusted: () => true, sessionId: () => "t", exec: vi.fn(async (cmd: string, args: string[]) => ({ code: 0, stdout: cmd === "codex" && args[1] === "list" ? "[]" : "", stderr: "" })) };
	mkdirSync(ctx.cwd);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

const norm = (text: string) => text.split(root).join("<ROOT>");
function files(dir: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const name of readdirSync(dir).sort()) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) Object.assign(out, files(path));
		else out[relative(root, path)] = name.endsWith(".json") ? norm(readFileSync(path, "utf8")) : "(file)";
	}
	return out;
}

test.each(agentHosts)("%s setup files and checks", async (agent) => {
	const before = JSON.parse(norm(JSON.stringify(agentChecks(ctx.cwd, agent))));
	const result = await initAgent(ctx, agent, { interactive: false, consent: true });
	const after = JSON.parse(norm(JSON.stringify(agentChecks(ctx.cwd, agent))));
	expect({ before, status: result.status, message: norm(result.message), changed: result.changedPaths.map(norm), files: files(root), calls: vi.mocked(ctx.exec).mock.calls, after }).toMatchSnapshot();
});
