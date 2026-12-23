import { expect, test, vi } from "vite-plus/test";
import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

test("mcp server exposes the six task tools", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-mcp-"));
	const client = new Client({ name: "test", version: "0" });
	await client.connect(new StdioClientTransport({
		command: "node", args: [join(import.meta.dirname, "../src/cli/index.ts"), "mcp"], cwd: dir,
		env: { ...process.env as Record<string, string>, DIBS_HOME: dir, DIBS_TRUST: "1", DIBS_SCOPE: "project", DIBS_SESSION: "mcp-test" },
	}));
	try {
		expect(client.getServerVersion()?.version).toBe(JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")).version);
		const text = (r: any) => r.content[0].text as string;
		expect((await client.listTools()).tools.map((t) => t.name).sort()).toEqual(["todo_create", "todo_edit", "todo_link", "todo_link_add", "todo_link_resolve", "todo_list", "todo_panel", "todo_status", "todo_wait"]);
		const created = text(await client.callTool({ name: "todo_create", arguments: { name: "mcp thing", description: "" } }));
		const id = /Created task (\S+)/.exec(created)![1];
		const k = { name: "idem", description: "", idempotency_key: "k1", human: "bob" };
		const i1 = /task (\S+)/.exec(text(await client.callTool({ name: "todo_create", arguments: k })))![1];
		expect(/task (\S+)/.exec(text(await client.callTool({ name: "todo_create", arguments: k })))![1]).toBe(i1);
		expect(text(await client.callTool({ name: "todo_list", arguments: { human: "bob" } }))).toContain("idem");
		const pan = JSON.parse(text(await client.callTool({ name: "todo_panel", arguments: { view: "project" } })));
		expect(pan.title).toMatch(/^Project tasks \(/);
		expect(JSON.stringify(pan.rows)).toContain("mcp thing");
		const since = text(await client.callTool({ name: "todo_panel", arguments: { view: "project" } }));
		const held = client.callTool({ name: "todo_panel", arguments: { view: "project", since } });
		expect(await Promise.race([held, new Promise((r) => setTimeout(r, 500, "waiting"))])).toBe("waiting");
		await client.callTool({ name: "todo_create", arguments: { name: "pushed", description: "" } });
		expect(text(await held)).toContain("pushed");
		// A stale `since` answers at once.
		expect(text(await client.callTool({ name: "todo_panel", arguments: { view: "project", since } }))).toContain("pushed");
		expect(text(await client.callTool({ name: "todo_list", arguments: {} }))).toContain("mcp thing");
		const waited = JSON.parse(text(await client.callTool({ name: "todo_wait", arguments: { ids: [id], timeout_seconds: 1 } })));
		expect(waited.open).toEqual([id]);
		expect((await client.callTool({ name: "todo_status", arguments: { id, status: "completed" } })).isError).toBeFalsy();
		expect(JSON.parse(text(await client.callTool({ name: "todo_wait", arguments: { ids: [id] } }))).done[0].id).toBe(id);
		expect((await client.callTool({ name: "todo_edit", arguments: { id } })).isError).toBe(true);
	} finally { await client.close(); rmSync(dir, { recursive: true, force: true }); }
}, 30000);

test("mcp server labels tasks with the client's name", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-mcp-"));
	const env: Record<string, string> = { ...process.env as Record<string, string>, DIBS_HOME: dir, DIBS_TRUST: "1", DIBS_SCOPE: "project" };
	// Clear env detection so only clientInfo can produce the label.
	for (const k of ["DIBS_AGENT", "CLAUDECODE", "AI_AGENT", "PI_CODING_AGENT", "CODEX_THREAD_ID"]) delete env[k];
	const client = new Client({ name: "claude-code", version: "0" });
	await client.connect(new StdioClientTransport({ command: "node", args: [join(import.meta.dirname, "../src/cli/index.ts"), "mcp"], cwd: dir, env }));
	try {
		await client.callTool({ name: "todo_create", arguments: { name: "who", description: "" } });
		const file = readdirSync(dir, { recursive: true, encoding: "utf8" }).find((f) => f.endsWith(".jsonl") && readFileSync(join(dir, f), "utf8").includes('"who"'))!;
		const task = readFileSync(join(dir, file), "utf8").trim().split("\n").map((l) => JSON.parse(l)).find((t) => t.name === "who");
		expect(task.created_by).toBe("claude-code");
	} finally { await client.close(); rmSync(dir, { recursive: true, force: true }); }
}, 30000);

test("mcp http mode labels tasks from per-request clientInfo", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-mcp-"));
	const env: Record<string, string> = { ...process.env as Record<string, string>, DIBS_HOME: dir, DIBS_TRUST: "1", DIBS_SCOPE: "project" };
	for (const k of ["DIBS_AGENT", "CLAUDECODE", "AI_AGENT", "PI_CODING_AGENT", "CODEX_THREAD_ID"]) delete env[k];
	const port = await new Promise<number>((resolve) => {
		const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); });
	});
	const proc = spawn("node", [join(import.meta.dirname, "../src/cli/index.ts"), "mcp", "--http", String(port)], { cwd: dir, env, stdio: "ignore" });
	try {
		const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
			name: "todo_create", arguments: { name: "who", description: "" },
			_meta: { "io.modelcontextprotocol/clientInfo": { name: "codex", version: "1" } },
		} });
		const res = await vi.waitFor(() => fetch(`http://127.0.0.1:${port}/mcp`, { method: "POST", body, headers: { "content-type": "application/json", accept: "application/json, text/event-stream" } }), { timeout: 10000 });
		expect(await res.text()).toContain("Created task");
		const file = readdirSync(dir, { recursive: true, encoding: "utf8" }).find((f) => f.endsWith(".jsonl") && readFileSync(join(dir, f), "utf8").includes('"who"'))!;
		const task = readFileSync(join(dir, file), "utf8").trim().split("\n").map((l) => JSON.parse(l)).find((t) => t.name === "who");
		expect(task.created_by).toBe("codex");
	} finally { proc.kill(); rmSync(dir, { recursive: true, force: true }); }
}, 30000);
