import { expect, test, vi } from "vite-plus/test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

vi.mock("@earendil-works/pi-tui", () => ({ truncateToWidth: (t: string) => t, Text: class { setText() {} render() { return []; } } }));
vi.mock("@earendil-works/pi-coding-agent", () => ({ getAgentDir: () => `${process.env.HOME}/.pi/agent` }));
process.env.DIBS_HOME = mkdtempSync(join(tmpdir(), "dibs-home-"));
const { listNote, listText, runTool } = await import("../src/core/tools.ts");
const { default: extension } = await import("../../../plugins/pi/index.ts");

// Temp store per test; DIBS_FILE keeps the real ~/.dibs untouched.
async function withStore<T>(fn: (t: (action: string, p: Record<string, any>) => ReturnType<typeof runTool>) => Promise<T>): Promise<T> {
	const dir = mkdtempSync(join(tmpdir(), "dibs-open-")), prev = [process.env.DIBS_FILE, process.env.DIBS_USER];
	process.env.DIBS_FILE = join(dir, "tasks.jsonl"); process.env.DIBS_USER = "octo";
	const ctx = { cwd: dir, trusted: () => true, sessionId: () => "s", exec: async () => ({ code: 1, stdout: "", stderr: "" }) } as any;
	const opts = { creator: "me-agent", claim: "c1", sync: async () => {} };
	try { return await fn((a, p) => runTool(ctx, a, p, opts)); }
	finally { for (const [k, v] of [["DIBS_FILE", prev[0]], ["DIBS_USER", prev[1]]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v; rmSync(dir, { recursive: true, force: true }); }
}
// One completed, one started, one blocked, one plain open task.
async function seed(t: (action: string, p: Record<string, any>) => ReturnType<typeof runTool>) {
	const done = (await t("create", { name: "finished", description: "" })).task!;
	await t("status", { id: done.id, status: "completed" });
	const started = (await t("create", { name: "in progress", description: "" })).task!;
	await t("status", { id: started.id, status: "started" });
	await t("create", { name: "blocked one", description: "", blocked_by: [done.id] });
	await t("create", { name: "plain open", description: "" });
	return { done, started };
}
const names = (text: string) => JSON.parse(text).map((x: any) => x.name).sort();

test("open true hides completed tasks and keeps started and blocked ones", () => withStore(async (t) => {
	await seed(t);
	expect(names((await t("list", { open: true })).text)).toEqual(["blocked one", "in progress", "plain open"]);
}));
test("no argument and open false return all tasks", () => withStore(async (t) => {
	await seed(t);
	const all = ["blocked one", "finished", "in progress", "plain open"];
	expect(names((await t("list", {})).text)).toEqual(all);
	expect(names((await t("list", { open: false })).text)).toEqual(all);
}));
test("open combines with query and human", () => withStore(async (t) => {
	await seed(t);
	const bob = (await t("create", { name: "bob open", description: "", human: "bob" })).task!;
	const bobDone = (await t("create", { name: "bob done", description: "", human: "bob" })).task!;
	await t("status", { id: bobDone.id, status: "completed" });
	expect(names((await t("list", { query: "bob" })).text)).toEqual(["bob done", "bob open"]);
	expect(names((await t("list", { open: true, query: "bob" })).text)).toEqual(["bob open"]);
	expect(names((await t("list", { open: true, human: "bob" })).text)).toEqual([bob.name]);
}));
test("empty open result names the open filter; without it the note is unchanged", () => withStore(async (t) => {
	await seed(t);
	expect((await t("list", { open: true, query: "finished" })).text).toContain("open");
	expect((await t("list", { query: "nomatch" })).text).toBe(listNote("[]", { query: "nomatch" }));
	expect(listNote("[]", {})).toBe("No tasks in this store yet.");
	expect(listNote("[]", { open: true })).toContain("open");
	expect(listNote("[]", { open: false })).toBe(listNote("[]", {}));
}));
test("todo_list open works through the MCP server", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-open-mcp-"));
	const client = new Client({ name: "test", version: "0" });
	await client.connect(new StdioClientTransport({
		command: "node", args: [join(import.meta.dirname, "../src/cli/index.ts"), "mcp"], cwd: dir,
		env: { ...process.env as Record<string, string>, DIBS_HOME: dir, DIBS_TRUST: "1", DIBS_SCOPE: "project", DIBS_SESSION: "open-test" },
	}));
	try {
		const text = (r: any) => r.content[0].text as string;
		const id = /Created task (\S+)/.exec(text(await client.callTool({ name: "todo_create", arguments: { name: "to finish", description: "" } })))![1];
		await client.callTool({ name: "todo_create", arguments: { name: "still open", description: "" } });
		await client.callTool({ name: "todo_status", arguments: { id, status: "completed" } });
		expect(text(await client.callTool({ name: "todo_list", arguments: { open: true } }))).not.toContain("to finish");
		expect(text(await client.callTool({ name: "todo_list", arguments: { open: true } }))).toContain("still open");
		expect(text(await client.callTool({ name: "todo_list", arguments: {} }))).toContain("to finish");
	} finally { await client.close(); rmSync(dir, { recursive: true, force: true }); }
}, 30000);
test("pi extension declares open and labels the call", async () => {
	const tools: Record<string, any> = {};
	extension({ registerTool: (t: any) => (tools[t.name] = t), registerCommand() {}, registerShortcut() {}, on() {}, appendEntry() {}, exec() { throw new Error("no exec"); } } as any);
	expect(Object.keys(tools.todo_list.parameters.properties)).toContain("open");
});

test("dibs list --open hides completed tasks; ready rejects the flag", () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-open-cli-"));
	const run = (...args: string[]) => spawnSync("node", [join(import.meta.dirname, "../src/cli/index.ts"), ...args], { cwd: dir, env: { ...process.env, DIBS_HOME: dir, DIBS_FILE: join(dir, "tasks.jsonl"), DIBS_TRUST: "1" }, encoding: "utf8" });
	try {
		const id = JSON.parse(run("create", "to finish", "--json").stdout).id;
		run("create", "still open");
		run("complete", id);
		const names = (...args: string[]) => JSON.parse(run(...args, "--json").stdout).map((t: any) => t.name);
		expect(names("list", "--open")).toEqual(["still open"]);
		expect(names("list", "--open", "--query", "finish")).toEqual([]);
		expect(names("task", "list", "--open")).toEqual(["still open"]);
		expect(names("list")).toEqual(["to finish", "still open"]);
		const human = run("list", "--open", "--human", "nobody");
		expect([human.status, human.stdout.trim()]).toEqual([0, ""]);
		expect(run("ready", "--open").stderr).toContain("Unknown flag for ready: --open");
	} finally { rmSync(dir, { recursive: true, force: true }); }
}, 30000);
test("todo_list still returns tasks when an adapter sync fails", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-open-sync-"));
	// The removed Dex adapter fails every sync without contacting anything.
	writeFileSync(join(dir, "config.json"), JSON.stringify({ adapters: { dex: { sync: true } } }));
	const transport = new StdioClientTransport({
		command: "node", args: [join(import.meta.dirname, "../src/cli/index.ts"), "mcp"], cwd: dir, stderr: "pipe",
		env: { ...process.env as Record<string, string>, DIBS_HOME: dir, DIBS_FILE: join(dir, "tasks.jsonl"), DIBS_TRUST: "1", DIBS_SESSION: "sync-test" },
	});
	let err = "";
	transport.stderr!.on("data", (chunk) => (err += chunk));
	const client = new Client({ name: "test", version: "0" });
	await client.connect(transport);
	try {
		await client.callTool({ name: "todo_create", arguments: { name: "kept", description: "" } });
		const r: any = await client.callTool({ name: "todo_list", arguments: {} });
		expect(r.isError).toBeFalsy();
		expect(r.content[0].text).toContain("kept");
		await vi.waitFor(() => expect(err).toContain("dex: sync failed"));
	} finally { await client.close(); rmSync(dir, { recursive: true, force: true }); }
}, 30000);

test("a long list is cut to whole tasks under Pi's 50 KB limit and stays valid JSON", () => {
	const tasks = Array.from({ length: 100 }, (_, i) => ({ id: `p-${i}`, name: "é", description: "é".repeat(500), completed: false, started_at: null }));
	const text = listText(tasks), rows = JSON.parse(text), last = rows.pop();
	expect(Buffer.byteLength(text)).toBeLessThan(50 * 1024);
	expect(rows).toEqual(tasks.slice(0, rows.length));
	expect(last).toEqual({ omitted: 100 - rows.length, note: expect.stringContaining("open: true") });
	expect(listText(tasks.slice(0, 3))).toBe(JSON.stringify(tasks.slice(0, 3)));
	expect(listText([])).toBe("[]");
});
