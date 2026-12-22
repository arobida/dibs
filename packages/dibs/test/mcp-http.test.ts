import { expect, test } from "vite-plus/test";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const cli = join(import.meta.dirname, "../src/cli/index.ts");
const text = (r: any) => r.content[0].text as string;

async function freePort() {
	const s = createServer();
	await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
	const port = (s.address() as AddressInfo).port;
	await new Promise((r) => s.close(r));
	return port;
}

function ready(child: ChildProcess) {
	return new Promise<void>((resolve, reject) => {
		let err = "";
		const t = setTimeout(() => reject(new Error(`mcp http did not start: ${err}`)), 10_000);
		child.stderr!.on("data", (b) => { err += b; if (err.includes("dibs mcp:")) { clearTimeout(t); resolve(); } });
		child.on("exit", (code) => reject(new Error(`mcp http exited ${code}: ${err}`)));
	});
}

async function withHttp(session: string | undefined, fn: (url: URL) => Promise<void>) {
	const dir = mkdtempSync(join(tmpdir(), "dibs-mcp-http-"));
	const env: Record<string, string | undefined> = { ...process.env, DIBS_HOME: join(dir, "home"), DIBS_TRUST: "1", DIBS_SCOPE: "project" };
	delete env.DIBS_SESSION;
	if (session) env.DIBS_SESSION = session;
	const port = await freePort();
	const child = spawn("node", [cli, "mcp", "--http", String(port)], { cwd: dir, env: env as Record<string, string>, stdio: ["ignore", "ignore", "pipe"] });
	try {
		await ready(child);
		await fn(new URL(`http://127.0.0.1:${port}/mcp`));
	} finally { child.kill(); rmSync(dir, { recursive: true, force: true }); }
}

async function connect(url: URL) {
	const client = new Client({ name: "test", version: "0" });
	await client.connect(new StreamableHTTPClientTransport(url));
	return client;
}

test("http todo_status without DIBS_SESSION is an error that changes nothing", async () => {
	await withHttp(undefined, async (url) => {
		const a = await connect(url);
		try {
			const created = text(await a.callTool({ name: "todo_create", arguments: { name: "guarded", description: "" } }));
			const id = /Created task (\S+)/.exec(created)![1];
			const before = text(await a.callTool({ name: "todo_list", arguments: {} }));
			expect((await a.listTools()).tools.map((t) => t.name)).toContain("todo_status");
			const r: any = await a.callTool({ name: "todo_status", arguments: { id, status: "started" } });
			expect(r.isError).toBe(true);
			expect(text(r)).toContain("DIBS_SESSION");
			expect(text(await a.callTool({ name: "todo_list", arguments: {} }))).toBe(before);
		} finally { await a.close(); }
	});
});

test("http clients without DIBS_SESSION cannot force each other's tasks", async () => {
	await withHttp(undefined, async (url) => {
		const a = await connect(url);
		const b = await connect(url);
		try {
			const id = /Created task (\S+)/.exec(text(await a.callTool({ name: "todo_create", arguments: { name: "mine", description: "" } })))![1];
			const before = text(await a.callTool({ name: "todo_list", arguments: {} }));
			const r: any = await b.callTool({ name: "todo_status", arguments: { id, status: "started", force: true } });
			expect(r.isError).toBe(true);
			expect(text(await a.callTool({ name: "todo_list", arguments: {} }))).toBe(before);
		} finally { await a.close(); await b.close(); }
	});
});

test("http create and list work without DIBS_SESSION", async () => {
	await withHttp(undefined, async (url) => {
		const a = await connect(url);
		try {
			expect(text(await a.callTool({ name: "todo_create", arguments: { name: "over http", description: "" } }))).toMatch(/Created task/);
			expect(text(await a.callTool({ name: "todo_list", arguments: {} }))).toContain("over http");
		} finally { await a.close(); }
	});
});

test("http todo_status works with DIBS_SESSION set", async () => {
	await withHttp("http-shared", async (url) => {
		const a = await connect(url);
		try {
			const id = /Created task (\S+)/.exec(text(await a.callTool({ name: "todo_create", arguments: { name: "shared", description: "" } })))![1];
			const r: any = await a.callTool({ name: "todo_status", arguments: { id, status: "started" } });
			expect(r.isError).toBeFalsy();
		} finally { await a.close(); }
	});
});

test("stdio todo_status works without DIBS_SESSION", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-mcp-stdio-"));
	const env: Record<string, string | undefined> = { ...process.env, DIBS_HOME: join(dir, "home"), DIBS_TRUST: "1", DIBS_SCOPE: "project" };
	delete env.DIBS_SESSION;
	const client = new Client({ name: "test", version: "0" });
	await client.connect(new StdioClientTransport({ command: "node", args: [cli, "mcp"], cwd: dir, env: env as Record<string, string> }));
	try {
		const id = /Created task (\S+)/.exec(text(await client.callTool({ name: "todo_create", arguments: { name: "stdio", description: "" } })))![1];
		const r: any = await client.callTool({ name: "todo_status", arguments: { id, status: "started" } });
		expect(r.isError).toBeFalsy();
	} finally { await client.close(); rmSync(dir, { recursive: true, force: true }); }
}, 30000);
