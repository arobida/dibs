import { beforeAll, expect, test } from "vite-plus/test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const root = join(import.meta.dirname, "..");
const repoRoot = join(root, "../..");
const tmp = mkdtempSync(join(tmpdir(), "dibs-npx-"));
const proj = mkdtempSync(join(tmpdir(), "dibs-npx-proj-"));
let tgz = "";
// plain node/npm only: drop directories containing vp from PATH
const PATH = (process.env.PATH ?? "").split(delimiter).filter((p) => !existsSync(join(p, "vp"))).join(delimiter);
const env = { ...process.env, PATH, DIBS_TRUST: "1", DIBS_HOME: join(tmp, "home"), DIBS_SESSION: "npx-test", DIBS_SCOPE: "project", npm_config_yes: "true" } as Record<string, string>;
const run = (cmd: string, args: string[]) => spawnSync(cmd, args, { cwd: proj, env, encoding: "utf8" });

beforeAll(() => {
	// No scripts: prepack would rewrite lib/ while other test files run it. `vp run test` builds lib/ first.
	const p = spawnSync("pnpm", ["--config.ignore-scripts=true", "pack", "--pack-destination", tmp], { cwd: root, encoding: "utf8" });
	expect(p.status, p.stderr).toBe(0);
	tgz = "file:" + join(tmp, readdirSync(tmp).find((f) => f.endsWith(".tgz"))!);
}, 120_000);

test("published package runs via npx on plain node", async () => {
	expect(run("node", ["--version"]).status).toBe(0);
	const init = run("npx", ["-y", tgz, "init", "-y", "--json"]);
	expect(init.status, init.stderr).toBe(0);
	expect(init.stderr).not.toContain("EBADENGINE");
	expect(JSON.parse(init.stdout).doctor.ok).toBe(true);
	const ver = run("npx", ["-y", tgz, "--version"]);
	expect(ver.status, ver.stderr).toBe(0);
	expect(ver.stdout.trim()).toBe(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version);
	const c = run("npx", ["-y", tgz, "create", "npx task"]);
	expect(c.status, c.stderr).toBe(0);
	expect(c.stdout).toContain("Created task");
	const l = run("npx", ["-y", tgz, "list", "--json"]);
	expect(l.status, l.stderr).toBe(0);
	expect(JSON.stringify(JSON.parse(l.stdout))).toContain("npx task");

	const client = new Client({ name: "test", version: "0" });
	await client.connect(new StdioClientTransport({ command: "npx", args: ["-y", tgz, "mcp"], cwd: proj, env }));
	try { expect((await client.listTools()).tools.length).toBeGreaterThan(0); } finally { await client.close(); }
}, 120_000);

test("npm install creates global .dibs via postinstall without overwriting existing config", () => {
	const installDir = mkdtempSync(join(tmpdir(), "dibs-postinstall-"));
	const freshHome = join(installDir, "dibs-home");
	const res = spawnSync("npm", ["--prefix", installDir, "install", "--no-audit", "--no-fund", tgz], { cwd: installDir, env: { ...env, DIBS_HOME: freshHome }, encoding: "utf8" });
	expect(res.status, res.stderr).toBe(0);
	expect(existsSync(join(freshHome, "config.json"))).toBe(true);
	expect(existsSync(join(freshHome, "projects", "projects.jsonl"))).toBe(true);

	// Reinstalling preserves existing global config and respects DIBS_NO_POSTINSTALL.
	const existingConfig = readFileSync(join(freshHome, "config.json"), "utf8");
	const res2 = spawnSync("npm", ["--prefix", installDir, "install", "--no-audit", "--no-fund", tgz], { cwd: installDir, env: { ...env, DIBS_HOME: freshHome }, encoding: "utf8" });
	expect(res2.status, res2.stderr).toBe(0);
	expect(readFileSync(join(freshHome, "config.json"), "utf8")).toBe(existingConfig);

	const skippedHome = join(installDir, "dibs-home-skipped");
	const skipDir = mkdtempSync(join(tmpdir(), "dibs-postinstall-skip-"));
	const res3 = spawnSync("npm", ["--prefix", skipDir, "install", "--no-audit", "--no-fund", tgz], { cwd: skipDir, env: { ...env, DIBS_HOME: skippedHome, DIBS_NO_POSTINSTALL: "1" }, encoding: "utf8" });
	expect(res3.status, res3.stderr).toBe(0);
	expect(existsSync(skippedHome)).toBe(false);
}, 120_000);

test("plugin packages pack cleanly with Pi skill and optional opencode peers", () => {
	const piDir = mkdtempSync(join(tmpdir(), "dibs-pack-pi-"));
	const p = spawnSync("pnpm", ["pack", "--pack-destination", piDir], { cwd: join(repoRoot, "plugins/pi"), encoding: "utf8" });
	expect(p.status, p.stderr).toBe(0);
	const piTgz = join(piDir, readdirSync(piDir).find((f) => f.endsWith(".tgz"))!);
	const entries = spawnSync("tar", ["-tzf", piTgz], { encoding: "utf8" }).stdout.split("\n");
	expect(entries).toContain("package/index.ts");
	expect(entries).toContain("package/skills/dibs/SKILL.md");
	expect(entries).toContain("package/CHANGELOG.md");

	const ocPkg = JSON.parse(readFileSync(join(repoRoot, "plugins/opencode/package.json"), "utf8"));
	for (const peer of Object.keys(ocPkg.peerDependencies ?? {})) {
		expect(ocPkg.peerDependenciesMeta?.[peer]?.optional).toBe(true);
	}
}, 60_000);
