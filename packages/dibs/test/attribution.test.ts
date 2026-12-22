import { spawnSync } from "node:child_process";
import { expect, test } from "vite-plus/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { syncAll } from "../src/core/adapters/sync-all.ts";
import { runFile } from "../src/core/tasks.ts";
import { parseTodo, todoLine } from "../src/core/todo.ts";

const cli = join(import.meta.dirname, "../src/cli/index.ts");
const home = mkdtempSync(join(tmpdir(), "dibs-attr-"));
const run = (cwd: string, env: Record<string, string>, ...args: string[]) => {
	const p = spawnSync("node", [cli, ...args], { cwd, env: { ...process.env, DIBS_HOME: home, DIBS_SESSION: "attr", DIBS_TRUST: "1", DIBS_SCOPE: "project", ...env } });
	return String(p.stdout);
};

test("created_by and human round trip through JSONL and todo.txt", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-attr-")), file = `${dir}/t.jsonl`;
	try {
		await runFile(file, ["create", "a", "--created-by", "@bob", "--human", "bob"]);
		const [t] = JSON.parse(await runFile(file, ["list"]) as string);
		expect(t).toMatchObject({ created_by: "@bob", human: "bob" });
		expect(parseTodo(todoLine(t))).toMatchObject({ created_by: "@bob", human: "bob" });
		await runFile(file, ["complete", t.id, "--completed-by", "pi"]);
		const [d] = JSON.parse(await runFile(file, ["list"]) as string);
		expect(d.completed_by).toBe("pi");
		expect(parseTodo(todoLine(d)).completed_by).toBe("pi");
		await runFile(file, ["edit", t.id, "--human", ""]);
		expect(JSON.parse(await runFile(file, ["list"]) as string)[0].human).toBeUndefined();
	} finally { rmSync(dir, { recursive: true, force: true }); }
});

test("CLI create records DIBS_AGENT and DIBS_USER; list --human filters", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-attr-"));
	run(cwd, { DIBS_AGENT: "codex", DIBS_USER: "alice" }, "create", "mine", "--human", "me");
	run(cwd, { DIBS_USER: "alice" }, "create", "agentwork");
	run(cwd, { DIBS_USER: "alice" }, "create", "theirs", "--human", "bob");
	const all = JSON.parse(run(cwd, {}, "list", "--json"));
	expect(all.find((t: any) => t.name === "mine")).toMatchObject({ created_by: "codex", human: "alice" });
	expect(all.find((t: any) => t.name === "agentwork").human).toBeUndefined();
	const mine = run(cwd, { DIBS_USER: "alice" }, "list", "--human", "me");
	expect(mine).toContain("mine @alice");
	expect(mine).not.toContain("theirs");
	expect(run(cwd, {}, "list", "--human", "bob")).toContain("theirs @bob");
});

test("created_by falls back to the detected host, then cli", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-attr-"));
	const clean = { DIBS_AGENT: "", CLAUDECODE: "", CODEX_THREAD_ID: "", PI_CODING_AGENT: "", AI_AGENT: "" };
	run(cwd, { ...clean, CLAUDECODE: "1" }, "create", "hosted");
	run(cwd, clean, "create", "bare");
	const all = JSON.parse(run(cwd, {}, "list", "--json"));
	expect(all.find((t: any) => t.name === "hosted").created_by).toBe("claude-code");
	expect(all.find((t: any) => t.name === "bare").created_by).toBe("cli");
});

test("sync with human filter leaves other tasks untouched", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-attr-")), file = `${dir}/t.jsonl`, remote = new Map<string, any>(); let n = 0;
	const adapter = { name: "fake", list: async () => [...remote.values()], update: async () => {},
		create: async (t: any) => { const id = `r${n++}`; remote.set(id, { ...t, id }); return id; } };
	const s: any = { adapters: { fake: { sync: true, human: "alice" } }, base: dir };
	try {
		await runFile(file, ["create", "ours", "--human", "alice"]); await runFile(file, ["create", "theirs", "--human", "bob"]); await runFile(file, ["create", "nobody"]);
		const ctx: any = { cwd: dir, exec: async () => ({ stdout: "", stderr: "", code: 1 }) };
		expect((await syncAll(ctx, s, file, { fake: () => adapter }))[0].error).toBeUndefined();
		expect([...remote.values()].map((t) => t.name)).toEqual(["ours"]);
		remote.clear(); // remote loses everything; filtered-out local tasks must survive further syncs
		await syncAll(ctx, s, file, { fake: () => adapter });
		const names = JSON.parse(await runFile(file, ["list"]) as string).map((t: any) => t.name).sort();
		expect(names).toEqual(["nobody", "ours", "theirs"]);
		expect([...remote.values()].map((t) => t.name)).toEqual([]);
	} finally { rmSync(dir, { recursive: true, force: true }); }
});
