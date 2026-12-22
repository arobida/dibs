import { expect, test } from "vite-plus/test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { completeTask, createTask, editTask, exportTodos, importTodos, readTasks, runFile, saveTasks, startTask } from "../src/core/tasks.ts";

const cli = join(import.meta.dirname, "../src/cli/index.ts");
const project = () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-actions-"));
	mkdirSync(join(cwd, ".dibs"));
	const env: Record<string, string> = { ...process.env as Record<string, string>, DIBS_HOME: mkdtempSync(join(tmpdir(), "dibs-actions-home-")), DIBS_TRUST: "1", DIBS_SCOPE: "project" };
	delete env.DIBS_SESSION;
	const run = (session: string, ...args: string[]) => {
		const p = spawnSync("node", [cli, ...args], { cwd, env: { ...env, DIBS_SESSION: session } });
		return { out: String(p.stdout), err: String(p.stderr), code: p.status };
	};
	const file = () => { const dir = join(cwd, ".dibs", "todos"); return join(dir, readdirSync(dir).find((f) => f.endsWith(".jsonl"))!); };
	return { cwd, env, run, file };
};
const tmpFile = () => join(mkdtempSync(join(tmpdir(), "dibs-actions-")), "proj.todos.jsonl");

test("a task left claimed by dead sessions can be released, then started", async () => {
	const { cwd, env, run, file } = project();
	const client = new Client({ name: "test", version: "0" });
	await client.connect(new StdioClientTransport({ command: "node", args: [cli, "mcp"], cwd, env: { ...env, DIBS_SESSION: "gone-mcp" } }));
	const made: any = await client.callTool({ name: "todo_create", arguments: { name: "stuck", description: "" } });
	await client.close();
	const id = /Created task (\S+)/.exec(made.content[0].text)![1];
	expect(run("dead", "start", id).code).toBe(0);
	expect(run("next", "start", id).code).toBe(1);
	const get = () => readTasks(file()).find((t) => t.id === id)!;
	const before = readFileSync(file(), "utf8"), claimed = get();
	const refused = run("next", "release", id);
	expect(refused.code).toBe(1);
	expect(refused.err).toContain("--yes");
	expect(readFileSync(file(), "utf8")).toBe(before);
	const released = run("next", "release", id, "--yes", "--json");
	expect(JSON.parse(released.out)).toMatchObject({ action: "released", id, noop: false });
	const free = get();
	expect(free.claimed_by).toBeUndefined();
	expect(free.started_at).toBe(claimed.started_at);
	expect(run("next", "release", id, "--yes").out).toContain("No claim on task");
	expect(run("next", "start", id).code).toBe(0);
	expect(get().claimed_by).toBe("cli:next");
}, 30000);

test("start on a finished task throws and changes nothing, even with force", async () => {
	const file = tmpFile();
	const id = (await createTask(file, { name: "done", claim: "cli:a" })).task.id;
	await completeTask(file, id, { claim: "cli:a" });
	const before = readFileSync(file, "utf8");
	await expect(startTask(file, id, { claim: "cli:a" })).rejects.toThrow("already completed");
	await expect(startTask(file, id, { claim: "cli:a", force: true })).rejects.toThrow("already completed");
	expect(readFileSync(file, "utf8")).toBe(before);
});

test("export drops links to tasks it leaves out, so it imports cleanly", async () => {
	const { run, file } = project();
	const create = (name: string, ...args: string[]) => JSON.parse(run("s", "create", name, "--json", ...args).out).id as string;
	const parent = create("parent"), keep = create("keep");
	const child = create("child", "--parent", parent, "--blocked-by", `${parent},${keep}`);
	saveTasks(file(), readTasks(file()).map((t) => (t.id === parent ? { ...t, name: "x parent", created: undefined } : t)));
	const before = readFileSync(file(), "utf8");
	const { text, skipped, dropped } = exportTodos(file());
	expect(skipped).toEqual([`#${parent} x parent`]);
	expect(dropped).toEqual([`#${child} parent #${parent}`, `#${child} blocker #${parent}`]);
	const copy = tmpFile();
	await importTodos(copy, text);
	expect(readTasks(copy).map((t) => t.name)).not.toContain("x parent");
	expect(readTasks(copy).find((t) => t.id === child)).toMatchObject({ blocked_by: [keep] });
	const plain = run("s", "export");
	expect(plain.out).toBe(text);
	expect(plain.err).toContain(`#${child} parent #${parent}`);
	expect(JSON.parse(run("s", "export", "--json").out).dropped).toEqual(dropped);
	const toFile = run("s", "export", "out.txt");
	expect(toFile.err).toContain(`#${child} blocker #${parent}`);
	expect(readFileSync(file(), "utf8")).toBe(before);
}, 30000);

test("mcp --global exits 1 and names the flag", () => {
	const r = project().run("s", "mcp", "--global");
	expect(r.code).toBe(1);
	expect(r.err).toContain("--global");
}, 30000);

test("complete shows what it unblocked, last in the text and as ids in JSON", () => {
	const { run } = project();
	const create = (name: string, ...args: string[]) => JSON.parse(run("s", "create", name, "--json", ...args).out).id as string;
	const a = create("a"), b = create("b", "--blocked-by", a), c = create("c", "--blocked-by", a);
	expect(run("s", "complete", a).out).toBe(`Completed task ${a} "a"; result: Completed; unblocked ${b} "b", ${c} "c"\n`);
	const d = create("d"), e = create("e", "--blocked-by", d);
	expect(JSON.parse(run("s", "complete", d, "--json").out).unblocked).toEqual([e]);
	expect(run("s", "complete", e).out).toBe(`Completed task ${e} "e"; result: Completed\n`);
	expect(JSON.parse(run("s", "complete", c, "--json").out)).not.toHaveProperty("unblocked");
}, 30000);

test("a blank id is an error", async () => {
	const file = tmpFile();
	const id = (await createTask(file, { name: "only" })).task.id;
	for (const blank of ["", "  "]) {
		await expect(createTask(file, { name: "n", blockedBy: [blank] })).rejects.toThrow("blank");
		await expect(editTask(file, id, { blockedBy: [blank] })).rejects.toThrow("blank");
		await expect(startTask(file, blank)).rejects.toThrow("blank");
	}
	expect(readTasks(file)).toHaveLength(1);
});

test("create rejects a blank --blocked-by and makes no task; edit \"\" still clears", async () => {
	const { run, file } = project();
	const a = JSON.parse(run("s", "create", "a", "--json").out).id as string;
	const b = JSON.parse(run("s", "create", "b", "--blocked-by", a, "--json").out).id as string;
	const before = readFileSync(file(), "utf8");
	for (const blank of ["", " ", ",", `${a},`, `${a},,${a}`]) {
		const r = run("s", "create", "n", "--blocked-by", blank);
		expect(r.code).toBe(1);
		expect(r.err).toContain("blank task id");
		await expect(runFile(file(), ["create", "n", "--blocked-by", blank]) as Promise<string>).rejects.toThrow("blank task id");
	}
	await expect(runFile(file(), ["create", "n", "--blocked-by"]) as Promise<string>).rejects.toThrow("blank task id");
	expect(readFileSync(file(), "utf8")).toBe(before);
	expect(run("s", "edit", b, "--blocked-by", "").code).toBe(0);
	expect(readTasks(file()).find((t) => t.id === b)!.blocked_by ?? []).toEqual([]);
}, 30000);
