import { expect, test } from "vite-plus/test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { sync } from "../src/core/adapters/sync.ts";
import { runFile } from "../src/core/tasks.ts";
import { setScope, settings, storeFile } from "../src/core/store.ts";

const mk = (cfg?: object) => {
	const home = mkdtempSync(`${tmpdir()}/dibs-sc-h-`), cwd = mkdtempSync(`${tmpdir()}/dibs-sc-p-`), prev = process.env.DIBS_HOME;
	process.env.DIBS_HOME = home; mkdirSync(`${cwd}/.dibs`);
	if (cfg) writeFileSync(`${cwd}/.dibs/config.json`, JSON.stringify(cfg));
	const ctx = { cwd, trusted: () => true, sessionId: () => "s", exec: async () => ({ stdout: "", stderr: "", code: 0 }) } as any;
	return { ctx, done: () => { process.env.DIBS_HOME = prev; if (prev === undefined) delete process.env.DIBS_HOME; rmSync(home, { recursive: true, force: true }); rmSync(cwd, { recursive: true, force: true }); } };
};

test("scope move keeps sync links: resync creates no duplicates", async () => {
	const { ctx, done } = mk(), remote = new Map<string, any>(); let n = 0;
	const adapter = { name: "fake", list: async () => [...remote.values()].map((t) => ({ ...t })), update: async () => {},
		create: async (t: any) => { const id = `r${n++}`; remote.set(id, { ...t, id }); return id; } };
	try {
		let s = settings(ctx), file = storeFile(ctx, s);
		await runFile(file, ["create", "a", "--human", "u"]); await runFile(file, ["create", "b", "--human", "u"]);
		await sync(file, s.base, adapter, "u");
		const count = async (f: string) => (JSON.parse(await runFile(f, ["list"]) as string) as any[]).length, r0 = remote.size, l0 = await count(file);
		for (const sc of ["global", "project"]) {
			await setScope(ctx, sc); s = settings(ctx); file = storeFile(ctx, s);
			await sync(file, s.base, adapter, "u");
			expect([remote.size, await count(file)]).toEqual([r0, l0]);
		}
	} finally { done(); }
});

test("project config adapters still apply in global scope", async () => {
	const { ctx, done } = mk({ id: "pid1", adapters: { things: { sync: true } } });
	try {
		await setScope(ctx, "global");
		expect(settings(ctx).adapters.things.sync).toBe(true);
	} finally { done(); }
});

test("a project config file outside the project root is refused", () => {
	const { ctx, done } = mk({ file: "../outside.jsonl" }), prev = process.env.DIBS_FILE;
	delete process.env.DIBS_FILE;
	try { expect(() => settings(ctx)).toThrow("must stay inside the project"); }
	finally { if (prev !== undefined) process.env.DIBS_FILE = prev; done(); }
});

test("two fresh snapshots racing storeFile register one project and share one file", () => {
	const { ctx, done } = mk(), prev = process.env.DIBS_FILE;
	delete process.env.DIBS_FILE;
	try {
		const a = settings(ctx), b = settings(ctx);
		expect(a.id).not.toBe(b.id);
		const fa = storeFile(ctx, a), fb = storeFile(ctx, b);
		expect(fb).toBe(fa);
		const lines = readFileSync(`${process.env.DIBS_HOME}/projects/projects.jsonl`, "utf8").trim().split("\n");
		expect(lines).toHaveLength(1);
	} finally { if (prev !== undefined) process.env.DIBS_FILE = prev; done(); }
});
