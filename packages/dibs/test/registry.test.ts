import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { doctor } from "../src/core/doctor.ts";
import { openStore, readConfig, registryFile } from "../src/core/store.ts";
import { runFile } from "../src/core/tasks.ts";
import type { Ctx } from "../src/core/ctx.ts";

let dir: string, home: string;
const locked: string[] = [];
const lockDown = (...paths: string[]) => paths.forEach((p) => { chmodSync(p, 0o555); locked.push(p); });
const project = (name: string): Ctx => {
	const cwd = join(dir, name);
	mkdirSync(cwd, { recursive: true });
	return { cwd, trusted: () => true, sessionId: () => dir, exec: vi.fn() } as unknown as Ctx;
};
const list = async (ctx: Ctx) => { const { file, settings } = openStore(ctx); return { file, settings, text: await runFile(file, ["list"]) }; };
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "dibs-registry-"));
	home = join(dir, "home");
	vi.stubEnv("DIBS_HOME", home); vi.stubEnv("DIBS_FILE", ""); vi.stubEnv("DIBS_SCOPE", "");
});
afterEach(() => {
	locked.splice(0).forEach((p) => chmodSync(p, 0o755));
	vi.unstubAllEnvs();
	rmSync(dir, { recursive: true, force: true });
});

test("list works with a read-only DIBS_HOME for a registered and a new project", async () => {
	const old = project("old"), first = await list(old);
	const registry = readFileSync(registryFile(), "utf8");
	lockDown(home, join(home, "projects"));
	const again = await list(old);
	expect(again.file).toBe(first.file);
	expect(again.settings.registered).toBe(true);

	const fresh = project("new"), one = await list(fresh), two = await list(fresh);
	expect(one.settings.registered).toBe(false);
	expect(two.settings.registered).toBe(false);
	expect(readConfig(join(fresh.cwd, ".dibs")).id).toBe(one.settings.id);
	expect(two.settings.id).toBe(one.settings.id);
	expect(two.file).toBe(one.file);
	expect(two.text).toBe(one.text);
	expect(readFileSync(registryFile(), "utf8")).toBe(registry);

	const checks = doctor(fresh).checks;
	expect(checks).toContainEqual(expect.objectContaining({ name: "registry-writable", status: "warn" }));
	expect(checks).toContainEqual(expect.objectContaining({ name: "registry", status: "warn" }));
});

test("list works when DIBS_HOME cannot be created", async () => {
	const parent = join(dir, "sealed");
	mkdirSync(parent);
	lockDown(parent);
	vi.stubEnv("DIBS_HOME", join(parent, "home"));
	const r = await list(project("new"));
	expect(r.settings.registered).toBe(false);
	expect(existsSync(join(parent, "home"))).toBe(false);
});

test("an unwritable project folder still fails", async () => {
	const ctx = project("sealed");
	lockDown(ctx.cwd);
	await expect(list(ctx)).rejects.toThrow("EACCES");
});

test("a cut-off last registry line does not break the next commands", async () => {
	const a = project("a"), first = await list(a);
	appendFileSync(registryFile(), '{"id":"cut');
	const b = project("b");
	await list(b);
	expect((await list(b)).settings.registered).toBe(true);
	expect((await list(a)).settings).toMatchObject({ id: first.settings.id, registered: true });
});

test.each(["read-only", "impossible to create"])("init works when DIBS_HOME is %s", async (kind) => {
	if (kind === "read-only") { await list(project("old")); lockDown(home, join(home, "projects")); }
	else { mkdirSync(join(dir, "sealed")); lockDown(join(dir, "sealed")); vi.stubEnv("DIBS_HOME", join(dir, "sealed", "home")); }
	const { cwd } = project("new");
	const p = spawnSync("node", [join(import.meta.dirname, "../src/cli/index.ts"), "init", "--yes", "--json"], { cwd, encoding: "utf8", env: { ...process.env, HOME: dir } });
	expect(p.stderr).toBe("");
	const r = JSON.parse(p.stdout);
	expect(existsSync(r.file)).toBe(true);
	expect(r.globalHome.created).toBe(false);
	expect(r.doctor.checks.filter((c: any) => c.status === "error")).toEqual([]);
	expect(p.status).toBe(0);
});
