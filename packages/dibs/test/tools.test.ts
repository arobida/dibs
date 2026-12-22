import { expect, vi, test } from "vite-plus/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("@earendil-works/pi-tui", () => ({ truncateToWidth: (t: string) => t, Text: class { setText() {} render() { return []; } } }));
vi.mock("@earendil-works/pi-coding-agent", () => ({ getAgentDir: () => `${process.env.HOME}/.pi/agent` }));
process.env.DIBS_HOME = mkdtempSync(join(tmpdir(), "dibs-home-"));
const { listNote, runTool } = await import("../src/core/tools.ts");
const { runFile } = await import("../src/core/tasks.ts");
const { default: extension } = await import("../../../plugins/pi/index.ts");

const o = { creator: "me-agent", claim: "c1", sync: async () => {} };
// Runs runTool against a temp store; DIBS_USER stands in for the GitHub user.
async function withStore<T>(fn: (t: (action: string, p: Record<string, any>, opts?: Partial<typeof o>) => ReturnType<typeof runTool>, file: string) => Promise<T>): Promise<T> {
	const dir = mkdtempSync(join(tmpdir(), "dibs-rt-")), prev = [process.env.DIBS_FILE, process.env.DIBS_USER];
	process.env.DIBS_FILE = join(dir, "tasks.jsonl"); process.env.DIBS_USER = "octo";
	try { return await fn((a, p, opts) => runTool({ cwd: dir, trusted: () => true, sessionId: () => "s", exec: async () => ({ code: 1, stdout: "", stderr: "" }) } as any, a, p, { ...o, ...opts }), process.env.DIBS_FILE); }
	finally { for (const [k, v] of [["DIBS_FILE", prev[0]], ["DIBS_USER", prev[1]]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v; rmSync(dir, { recursive: true, force: true }); }
}
test("create drops an empty description, leaves human unset and returns the task", () => withStore(async (t, file) => {
	const { text, task } = await t("create", { name: "n", description: "" });
	expect(text).toContain("no description");
	expect(task).toMatchObject({ name: "n", created_by: "me-agent" });
	expect(task!.human).toBeUndefined();
	expect(JSON.parse(await runFile(file, ["list"]))[0].id).toBe(task!.id);
}));
test("create: human \"\" means not given; human and idempotency_key pass through", () => withStore(async (t) => {
	expect((await t("create", { name: "a", human: "" })).task!.human).toBeUndefined();
	const b = await t("create", { name: "b", human: "bob", idempotency_key: "k1" });
	expect(b.task).toMatchObject({ human: "bob", idempotency_key: "k1" });
	expect((await t("create", { name: "b", human: "bob", idempotency_key: "k1" })).text).toContain("Already created");
}));
test("human me resolves via DIBS_USER and filters list", () => withStore(async (t) => {
	await t("create", { name: "mine", description: "", human: "me" });
	await t("create", { name: "theirs", description: "", human: "bob" });
	expect(JSON.parse((await t("list", { human: "me" })).text).map((x: any) => x.name)).toEqual(["mine"]);
}));
test("blocked_by arrays work on edit; edit needs a field; description \"\" clears", () => withStore(async (t) => {
	const a = (await t("create", { name: "a", description: "d" })).task!, b = (await t("create", { name: "b", description: "" })).task!;
	expect((await t("edit", { id: b.id, blocked_by: [a.id] })).task!.blocked_by).toEqual([a.id]);
	expect((await t("edit", { id: a.id, description: "" })).task!.description ?? "").toBe("");
	await expect(t("edit", { id: a.id })).rejects.toThrow("at least one");
}));
test("status completed uses claim, result and creator; started returns the full id", () => withStore(async (t) => {
	const a = (await t("create", { name: "a", description: "" })).task!;
	expect((await t("status", { id: a.id.slice(a.id.indexOf("-") + 1), status: "started" })).task!.id).toBe(a.id);
	const done = await t("status", { id: a.id, status: "completed", force: true });
	expect(done.text).toContain("result: Completed");
	expect(done.task).toMatchObject({ completed: true });
	await expect(t("status", { id: a.id, status: "started", result: "x" })).rejects.toThrow("result is only");
}));
test("sync runs before list and after a change, not after wait", () => withStore(async (t) => {
	let n = 0;
	const sync = async () => { n++; };
	const a = (await t("create", { name: "a", description: "" }, { sync })).task!;
	expect(n).toBe(1);
	await t("list", {}, { sync });
	expect(n).toBe(2);
	await t("wait", { ids: [a.id], timeout_seconds: 1 }, { sync });
	expect(n).toBe(2);
}));

test("Pi tracks the full id when started by a short prefix", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-tools-")), prev = process.env.DIBS_FILE;
	process.env.DIBS_FILE = join(dir, "tasks.jsonl");
	try {
		const tools: Record<string, any> = {}, entries: any[] = [];
		extension({ registerTool: (t: any) => (tools[t.name] = t), registerCommand() {}, registerShortcut() {}, on() {}, appendEntry: (_k: string, d: any) => entries.push(d), exec() { throw new Error("no exec"); } } as any);
		const ctx = { cwd: dir, hasUI: false, isProjectTrusted: () => true, ui: { notify() {} }, sessionManager: { getSessionId: () => "s" } };
		const call = async (n: string, p: any) => (await tools[n].execute("c", p, undefined, undefined, ctx)).content[0].text;
		const full = (await call("todo_create", { name: "one", description: "" })).match(/Created task (\S+)/)![1];
		expect(entries).toEqual([]);
		await call("todo_status", { id: full.slice(full.indexOf("-") + 1), status: "started" });
		expect(entries).toEqual([{ id: full }]);
	} finally {
		if (prev === undefined) delete process.env.DIBS_FILE; else process.env.DIBS_FILE = prev;
		rmSync(dir, { recursive: true, force: true });
	}
});
test("array query becomes repeated --query flags and matches any item", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-q-")), file = join(dir, "t.todos.jsonl");
	try {
		const { writeFileSync } = await import("node:fs");
		writeFileSync(file, ["p-a1", "p-b2", "p-c3"].map((id) => JSON.stringify({ id, name: id, completed: false, started_at: null })).join("\n") + "\n");
		expect(JSON.parse(await runFile(file, ["list", "--query", "a1", "--query", "B2"])).map((t: any) => t.id)).toEqual(["p-a1", "p-b2"]);
	} finally { rmSync(dir, { recursive: true, force: true }); }
});
test("an empty list result explains the query instead of returning []", () => {
	expect(listNote('[{"id":"x"}]', { query: "x" })).toBe('[{"id":"x"}]');
	const note = listNote("[]", { query: "p-a1 OR p-b2" });
	expect(note).toContain('No tasks match query "p-a1 OR p-b2"');
	expect(note).toContain("OR are matched literally");
	expect(listNote("[]", { query: ["a", "b"], ready: true })).toContain('query "a" or "b", ready');
	expect(listNote("[]", {})).toBe("No tasks in this store yet.");
});
test("ready and list filter by query", () => withStore(async (t) => {
	await t("create", { name: "alpha", description: "", human: "" });
	await t("create", { name: "beta", description: "", human: "" });
	expect(JSON.parse((await t("list", { ready: true, query: "alp" })).text).map((x: any) => x.name)).toEqual(["alpha"]);
	expect(JSON.parse((await t("list", { query: ["ALP", " ", "bet"] })).text).map((x: any) => x.name)).toEqual(["alpha", "beta"]);
}));
