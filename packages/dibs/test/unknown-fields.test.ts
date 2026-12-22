import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { sync } from "../src/core/adapters/sync.ts";
import { syncAll } from "../src/core/adapters/sync-all.ts";
import { doctor } from "../src/core/doctor.ts";
import { mergeDexTasks } from "../src/core/imports/dex.ts";
import { initStore, settings } from "../src/core/store.ts";
import { exportTodos, releaseClaims, releaseTask, runFile } from "../src/core/tasks.ts";
import type { Ctx } from "../src/core/ctx.ts";

const upgrade = "unknown field due: written by a newer dibs, upgrade to change this store";
// Two open tasks: one claimed and started, one carrying an empty unknown field that must not be dropped either.
const records = [{ id: "t-a", name: "a", completed: false, started_at: "2026-01-01T00:00:00Z", claimed_by: "cli:x", human: "u" }, { id: "t-b", name: "b", completed: false, started_at: null, human: "u", due: "" }];
const text = records.map((r) => JSON.stringify(r) + "\n").join("");
let dir: string, file: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "dibs-unknown-"));
	file = join(dir, "t.todos.jsonl");
	writeFileSync(file, text);
	vi.stubEnv("DIBS_HOME", join(dir, "home")); vi.stubEnv("DIBS_FILE", ""); vi.stubEnv("DIBS_SCOPE", "project"); vi.stubEnv("DIBS_THINGS_TOKEN", "");
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });
const untouched = () => { expect(readFileSync(file, "utf8")).toBe(text); expect(readdirSync(dir)).toEqual(["t.todos.jsonl"]); };
const fake = () => {
	const calls: string[] = [];
	return { calls, adapter: { name: "fake", list: async () => [{ id: "r1", name: "remote", completed: false, started_at: null }], create: async () => { calls.push("create"); return "r2"; }, update: async () => { calls.push("update"); } } };
};

test("list and ready work and keep the unknown field", () => {
	expect(JSON.parse(runFile(file, ["list"]) as string)).toEqual(records);
	expect(JSON.parse(runFile(file, ["ready"]) as string).map((t: any) => t.id)).toEqual(["t-b"]);
	untouched();
});

test.each([
	["create", "c"], ["start", "t-b"], ["edit", "t-b", "--name", "z"], ["complete", "t-b"], ["import", "new one"], ["release", "--claim", "cli:x"],
	["put", JSON.stringify({ id: "t-b", name: "z" })],
])("%s fails with the upgrade message and writes nothing", async (...args) => {
	await expect(runFile(file, args)).rejects.toThrow(upgrade);
	untouched();
});

test("release, session-end release and dex merge fail the same way", async () => {
	await expect(releaseTask(file, "t-a")).rejects.toThrow(upgrade);
	await expect(releaseClaims(file, "cli:x")).rejects.toThrow(upgrade);
	await expect(mergeDexTasks(file, [{ id: "d", name: "d", completed: false, started_at: null }], dir)).rejects.toThrow(upgrade);
	untouched();
});

test("put and todo import input stays strict", async () => {
	writeFileSync(file, "");
	await expect(runFile(file, ["put", JSON.stringify({ id: "z", name: "z", completed: false, due: "x" })])).rejects.toThrow("unknown key due");
	await expect(mergeDexTasks(file, [{ id: "d", name: "d", completed: false, started_at: null, due: "x" } as any], dir)).rejects.toThrow("unknown key due");
	expect(readFileSync(file, "utf8")).toBe("");
});

test("sync fails before touching the remote or the links file", async () => {
	const { adapter, calls } = fake(), links = join(dir, "sync", "fake.jsonl");
	await expect(sync(file, dir, adapter, "u")).rejects.toThrow(upgrade);
	const [r] = await syncAll({} as Ctx, { adapters: { fake: { sync: true, human: "u" } }, base: dir } as any, file, { fake: () => adapter });
	expect((r.error as Error).message).toBe(upgrade);
	expect(calls).toEqual([]);
	expect(existsSync(links)).toBe(false);
	expect(readFileSync(file, "utf8")).toBe(text);
});

test("doctor warns about unknown fields and still rejects invalid records", () => {
	const ctx: Ctx = { cwd: join(dir, "project"), trusted: () => true, sessionId: () => dir, exec: vi.fn(async () => { throw new Error("no execution"); }) };
	mkdirSync(ctx.cwd);
	const store = initStore(ctx);
	expect(settings(ctx).base.startsWith(dir)).toBe(true);
	writeFileSync(store, text);
	expect(doctor(ctx).checks).toContainEqual({ name: "tasks", status: "warn", message: expect.stringMatching(/unknown field\(s\) due.*upgrade dibs/) });
	writeFileSync(store, text + '{"id":"x"}\n');
	expect(doctor(ctx).checks).toContainEqual({ name: "tasks", status: "error", message: `Invalid task JSONL: ${store}:3` });
});

test("export names the unknown fields it leaves out", () => {
	expect(exportTodos(file).unknown).toEqual(["#t-b due"]);
	const run = (...args: string[]) => spawnSync("node", [join(import.meta.dirname, "../src/cli/index.ts"), "export", ...args], { cwd: dir, env: { ...process.env, DIBS_FILE: file, DIBS_TRUST: "1" }, encoding: "utf8" });
	const plain = run();
	expect(plain.stdout).toBe(exportTodos(file).text);
	expect(plain.stderr).toContain("Left out fields this dibs does not know:\n#t-b due");
	expect(JSON.parse(run("--json").stdout).unknown).toEqual(["#t-b due"]);
	expect(JSON.parse(run("out.txt", "--json").stdout).unknown).toEqual(["#t-b due"]);
}, 30000);

test("dex merge with nothing to add succeeds on a newer store", async () => {
	expect(await mergeDexTasks(file, [{ id: "t-a", name: "a", completed: false, started_at: null }], dir)).toBe(0);
	untouched();
});
