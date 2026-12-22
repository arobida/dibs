import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { syncAll } from "../src/core/adapters/sync-all.ts";
import { sync } from "../src/core/adapters/sync.ts";
import { globalDir, migrate, openStore, setScope } from "../src/core/store.ts";
import { runFile } from "../src/core/tasks.ts";
import type { Ctx } from "../src/core/ctx.ts";

let dir: string, home: string, cwd: string, ctx: Ctx;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "dibs-safety-"));
	home = join(dir, "home"); cwd = join(dir, "proj");
	mkdirSync(cwd);
	ctx = { cwd, trusted: () => true, sessionId: () => dir, exec: vi.fn() } as unknown as Ctx;
	vi.stubEnv("DIBS_HOME", home); vi.stubEnv("DIBS_FILE", ""); vi.stubEnv("DIBS_SCOPE", "");
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });

const files = (root: string) => existsSync(root) ? readdirSync(root, { recursive: true }) as string[] : [];
const locks = () => files(dir).filter((f) => f.endsWith(".lock"));
const count = async () => (JSON.parse(await runFile(openStore(ctx).file, ["list"]) as string) as any[]).length;
// Named "things": that is the links file a move locks. `gate` holds list() open so a move starts mid-sync.
const fake = () => {
	const remote = new Map<string, any>(); let n = 0, started = () => {}, gate: Promise<void> | undefined;
	const adapter = { name: "things", update: async () => {},
		list: async () => { started(); await gate; return [...remote.values()].map((t) => ({ ...t })); },
		create: async (t: any) => { const id = `r${n++}`; remote.set(id, { ...t, id }); return id; } };
	const hold = () => { let open!: () => void; gate = new Promise((r) => { open = r; }); return { running: new Promise<void>((r) => { started = r; }), open }; };
	return { remote, adapter, hold };
};
const syncNow = (adapter: any) => { const { file, settings } = openStore(ctx); return sync(file, settings.base, adapter, "u"); };

test("user files survive project to global to project, twice", async () => {
	const { settings: s } = openStore(ctx), global = globalDir(s);
	await runFile(openStore(ctx).file, ["create", "a"]);
	const before = await count();
	for (let i = 0; i < 2; i++) {
		await setScope(ctx, "global");
		writeFileSync(join(global, "notes.md"), "global notes");
		writeFileSync(join(s.local, "notes.md"), "local notes");
		expect(await count()).toBe(before);
		await setScope(ctx, "project");
		expect(await count()).toBe(before);
		expect(readFileSync(join(global, "notes.md"), "utf8")).toBe("global notes");
		expect(readFileSync(join(s.local, "notes.md"), "utf8")).toBe("local notes");
	}
	expect(locks()).toEqual([]);
});

test("empty folders at the target do not block a move; data there is never overwritten", async () => {
	const { file, settings: s } = openStore(ctx), global = globalDir(s);
	mkdirSync(join(global, "todos"), { recursive: true }); mkdirSync(join(global, "sync"));
	writeFileSync(join(global, "sync", "things.jsonl"), "theirs\n");
	const mine = readFileSync(file, "utf8");
	await expect(setScope(ctx, "global")).rejects.toThrow("already exists");
	expect(readFileSync(join(global, "sync", "things.jsonl"), "utf8")).toBe("theirs\n");
	expect(readFileSync(file, "utf8")).toBe(mine);
	rmSync(join(global, "sync", "things.jsonl"));
	await setScope(ctx, "global");
	expect(readFileSync(openStore(ctx).file, "utf8")).toBe(mine);
});

test.each(["scope", "migrate"])("%s during a sync leaves one remote copy after the next sync", async (kind) => {
	const { remote, adapter, hold } = fake();
	await runFile(openStore(ctx).file, ["create", "a", "--human", "u"]);
	const { running, open } = hold();
	const syncing = syncNow(adapter);
	await running;
	const moving = kind === "scope" ? setScope(ctx, "global") : migrate(ctx, ".agents/dibs");
	await new Promise((r) => setTimeout(r, 60));
	open();
	await Promise.all([syncing, moving]);
	await syncNow(adapter);
	expect(remote.size).toBe(1);
	expect(await count()).toBe(2); // with Hello World
	expect(locks()).toEqual([]);
});

test("sync refuses a todos file that is gone, leaving links alone", async () => {
	const base = join(dir, "base");
	await expect(sync(join(base, "todos", "gone.jsonl"), base, fake().adapter, "u")).rejects.toThrow("no longer exists");
	expect(existsSync(base)).toBe(false);
});

test.each(["global", "project"])("scope %s --dry-run in a new project creates no files", (scope) => {
	mkdirSync(home);
	const p = spawnSync("node", [join(import.meta.dirname, "../src/cli/index.ts"), "scope", scope, "--dry-run"], { cwd, encoding: "utf8", env: { ...process.env, HOME: dir, DIBS_TRUST: "1" } });
	expect(p.stderr).toBe("");
	expect(p.stdout).toContain(scope === "global" ? `proj.<new id>` : "Already project scope");
	expect(files(cwd)).toEqual([]);
	expect(files(home)).toEqual([]);
});

test("migrate --dry-run creates no files", async () => {
	expect(await migrate(ctx, ".agents/dibs", { dryRun: true })).toContain("Would move");
	expect(files(cwd)).toEqual([]);
	expect(files(home)).toEqual([]);
});

test("an explicit file that does not exist yet still pulls remote tasks", async () => {
	const { remote, adapter } = fake(), file = join(dir, "new", "x.jsonl");
	remote.set("r", { id: "r", name: "pulled", completed: false, started_at: null });
	expect(await syncAll(ctx, { file, base: join(dir, "base"), adapters: { things: { sync: true, human: "u" } } } as any, file, { things: () => adapter as any })).toEqual([{ name: "things" }]);
	expect(readFileSync(file, "utf8")).toContain("pulled");
});

test("scope fails up front, dry run or not, when the registry is not writable", async () => {
	mkdirSync(home);
	try {
		chmodSync(home, 0o555);
		await expect(setScope(ctx, "global", { dryRun: true })).rejects.toThrow("could not be registered");
		expect(files(cwd)).toEqual([]);
		expect(files(home)).toEqual([]);
		chmodSync(home, 0o755);
		const { file } = openStore(ctx), before = files(dir);
		chmodSync(join(home, "projects"), 0o555);
		for (const dryRun of [true, false]) await expect(setScope(ctx, "global", { dryRun })).rejects.toThrow("is not writable");
		expect(files(dir)).toEqual(before);
		expect(openStore(ctx).file).toBe(file);
	} finally { chmodSync(home, 0o755); if (existsSync(join(home, "projects"))) chmodSync(join(home, "projects"), 0o755); }
});

test("a stale lock at the target does not block a move; a live one does", async () => {
	const { file, settings: s } = openStore(ctx), global = globalDir(s), mine = readFileSync(file, "utf8");
	const lock = join(global, "todos", `${s.name}.todos.jsonl.lock`);
	mkdirSync(join(global, "todos"), { recursive: true });
	writeFileSync(lock, `${process.pid}:live`);
	await expect(setScope(ctx, "global")).rejects.toThrow("already exists");
	writeFileSync(lock, `${spawnSync("node", ["-e", ""]).pid}:dead`);
	expect(await setScope(ctx, "global", { dryRun: true })).toContain("Would set scope");
	expect(existsSync(lock)).toBe(true);
	await setScope(ctx, "global");
	expect(readFileSync(openStore(ctx).file, "utf8")).toBe(mine);
	expect(locks()).toEqual([]);
});
