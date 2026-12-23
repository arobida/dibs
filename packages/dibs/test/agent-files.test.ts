import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { chmodSync, existsSync, lstatSync, mkdtempSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { initAgent, removeAgent } from "../src/core/init-agent.ts";
import type { Ctx } from "../src/core/ctx.ts";
let ctx: Ctx, root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "dibs-files-"));
	vi.stubEnv("HOME", root); vi.stubEnv("CODEX_HOME", join(root, "codex"));
	ctx = { cwd: join(root, "project"), trusted: () => true, sessionId: () => "t", exec: vi.fn(async (cmd: string, args: string[]) => ({ code: 0, stdout: cmd === "codex" && args[1] === "list" ? "[]" : "", stderr: "" })) };
	mkdirSync(ctx.cwd);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

const setup = (agent: any) => initAgent(ctx, agent, { interactive: false, consent: true });
const skillDirs = { cursor: ".cursor", opencode: ".opencode", codex: ".agents" } as const;
const configs = [["cursor", ".cursor/mcp.json", "mcpServers"], ["opencode", "opencode.json", "mcp"]] as const;
const put = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };

test.each(["cursor", "opencode", "codex"] as const)("%s removal keeps a custom SKILL.md and names it", async agent => {
	const dir = join(ctx.cwd, skillDirs[agent], "skills/dibs"), skill = join(dir, "SKILL.md");
	put(skill, "custom skill"); put(join(dir, "notes.md"), "notes");
	for (const dryRun of [true, false]) {
		const result = await removeAgent(ctx, agent, { dryRun });
		expect(result.message).toContain(skill);
		expect(result.message).toContain("by hand");
		expect(result.changedPaths).not.toContain(skill);
		expect(result.changedPaths).not.toContain(dir);
		expect(readFileSync(skill, "utf8")).toBe("custom skill");
		expect(readFileSync(join(dir, "notes.md"), "utf8")).toBe("notes");
	}
});

test.each(["cursor", "opencode", "codex"] as const)("%s removal deletes the shipped skill and its empty folder", async agent => {
	const dir = join(ctx.cwd, skillDirs[agent], "skills/dibs");
	await setup(agent);
	expect((await removeAgent(ctx, agent, { dryRun: true })).changedPaths).toContain(dir);
	expect(existsSync(join(dir, "SKILL.md"))).toBe(true);
	expect((await removeAgent(ctx, agent)).changedPaths).toContain(dir);
	expect(existsSync(dir)).toBe(false);
});

test("removal deletes the shipped SKILL.md but keeps the folder of an extra file", async () => {
	const dir = join(ctx.cwd, ".cursor/skills/dibs"), skill = join(dir, "SKILL.md");
	await setup("cursor"); put(join(dir, "notes.md"), "notes");
	expect((await removeAgent(ctx, "cursor", { dryRun: true })).changedPaths).toContain(skill);
	expect(existsSync(skill)).toBe(true);
	expect((await removeAgent(ctx, "cursor")).changedPaths).toContain(skill);
	expect(existsSync(skill)).toBe(false);
	expect(readFileSync(join(dir, "notes.md"), "utf8")).toBe("notes");
});

test("removal keeps a symlinked skill folder", async () => {
	const dir = join(ctx.cwd, ".cursor/skills/dibs"), real = join(root, "shared");
	put(join(real, "SKILL.md"), readFileSync("skills/dibs/SKILL.md", "utf8"));
	mkdirSync(dirname(dir), { recursive: true }); symlinkSync(real, dir);
	const result = await removeAgent(ctx, "cursor");
	expect(result.message).toContain(dir);
	expect(lstatSync(dir).isSymbolicLink()).toBe(true);
	expect(existsSync(join(real, "SKILL.md"))).toBe(true);
});

test.each(configs)("%s leaves a commented config byte for byte", async (agent, file, key) => {
	const path = join(ctx.cwd, file), text = `// mine\n{ "${key}": {}, }\n`;
	put(path, text);
	const added = await setup(agent);
	expect(added.status).toBe("pending");
	expect(added.message).toContain(path);
	expect(added.message).toContain(`"DIBS_AGENT": "${agent}"`);
	expect(added.changedPaths).toEqual([join(ctx.cwd, skillDirs[agent], "skills/dibs/SKILL.md")]);
	expect(readFileSync(path, "utf8")).toBe(text);

	const configured = `// mine\n{ "${key}": { "dibs": { "command": "mine", "env": { "KEY": "s3cret" } } } }\n`;
	put(path, configured);
	expect((await setup(agent)).message).toContain("Existing dibs MCP entry");
	for (const dryRun of [true, false]) {
		const removal = await removeAgent(ctx, agent, { dryRun });
		expect(removal.status).toBe("pending");
		expect(removal.message).toContain(path);
		expect(removal.message).toContain(`"dibs" entry under "${key}"`);
		expect(removal.message).not.toContain("s3cret");
		expect(removal.changedPaths).not.toContain(path);
		expect(readFileSync(path, "utf8")).toBe(configured);
	}
});

test.each(configs)("%s leaves a symlinked config alone", async (agent, file, key) => {
	const path = join(ctx.cwd, file), real = join(root, "real.json");
	mkdirSync(dirname(path), { recursive: true }); symlinkSync(real, path);
	// dangling
	const dangling = await setup(agent);
	expect(dangling.status).toBe("pending");
	expect(dangling.message).toContain(path);
	expect(existsSync(real)).toBe(false);
	expect((await removeAgent(ctx, agent)).message).not.toContain(path);
	expect(lstatSync(path).isSymbolicLink()).toBe(true);

	writeFileSync(real, "{}");
	expect((await setup(agent)).status).toBe("pending");
	expect(readFileSync(real, "utf8")).toBe("{}");

	const configured = `{"${key}":{"dibs":{"command":"mine"}}}`;
	writeFileSync(real, configured);
	const removal = await removeAgent(ctx, agent);
	expect(removal.status).toBe("pending");
	expect(removal.message).toContain(path);
	expect(readFileSync(real, "utf8")).toBe(configured);
	expect(lstatSync(path).isSymbolicLink()).toBe(true);
});

test.each(configs)("%s rewrite keeps the file mode", async (agent, file) => {
	const path = join(ctx.cwd, file), mode = () => statSync(path).mode & 0o777;
	put(path, "{}");
	const umask = process.umask(0o077);
	try {
		for (const wanted of [0o644, 0o664]) {
			chmodSync(path, wanted);
			expect((await setup(agent)).status).toBe("configured");
			expect(mode()).toBe(wanted);
			await removeAgent(ctx, agent);
			expect(mode()).toBe(wanted);
		}
	} finally { process.umask(umask); }
});

test("opencode setup writes mcp.servers and removal leaves other servers", async () => {
	const path = join(ctx.cwd, "opencode.json"), read = () => JSON.parse(readFileSync(path, "utf8"));
	put(path, `{"mcp":{"old":{"type":"local","command":["old"]}}}`);
	expect((await setup("opencode")).status).toBe("configured");
	expect(read().mcp.old).toBeTruthy();
	expect(read().mcp.servers.dibs).toMatchObject({ type: "local", environment: { DIBS_AGENT: "opencode" } });
	expect(read().mcp.servers.dibs).not.toHaveProperty("enabled");
	await removeAgent(ctx, "opencode");
	expect(read()).toEqual({ mcp: { old: { type: "local", command: ["old"] } } });
});

test.each([["opencode.json", "mcp"], ["opencode.json", "mcp.servers"], ["opencode.jsonc", "mcp"], ["opencode.jsonc", "mcp.servers"]])("opencode setup keeps a dibs entry in %s under %s, and removal deletes it", async (file, key) => {
	const path = join(ctx.cwd, file), servers = { dibs: { type: "local", command: ["mine"] } };
	const text = JSON.stringify({ mcp: key === "mcp" ? servers : { servers } });
	put(path, text);
	if (file === "opencode.jsonc") put(join(ctx.cwd, "opencode.json"), "{}");
	expect((await setup("opencode")).message).toContain(`Existing dibs MCP entry in ${path}`);
	expect(readFileSync(path, "utf8")).toBe(text);
	expect((await removeAgent(ctx, "opencode", { dryRun: true })).changedPaths).toContain(path);
	expect(readFileSync(path, "utf8")).toBe(text);
	await removeAgent(ctx, "opencode");
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ mcp: {} });
});

test("opencode setup adds to an existing opencode.jsonc instead of creating opencode.json", async () => {
	const path = join(ctx.cwd, "opencode.jsonc");
	put(path, "{}");
	expect((await setup("opencode")).changedPaths).toContain(path);
	expect(existsSync(join(ctx.cwd, "opencode.json"))).toBe(false);
});

test("Cursor setup says how to approve the MCP server", async () => {
	expect((await setup("cursor")).message).toContain("cursor-agent mcp enable dibs");
});
