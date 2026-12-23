import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const cli = join(import.meta.dirname, "../src/cli/index.ts");
const text = (r: any) => r.content[0].text as string;
// Reports every file watcher the server opens and closes, since a wait that keeps running is invisible to the client.
const spy = `data:text/javascript,${encodeURIComponent(`
import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
const watch = fs.watch; let open = 0;
fs.watch = (...a) => { const w = watch(...a); console.error("watchers=" + ++open); w.on("close", () => console.error("watchers=" + --open)); return w; };
syncBuiltinESMExports();`)}`;
const args = ["--import", spy, cli, "mcp"];

let dir: string, env: Record<string, string>, log: string, child: ChildProcess | undefined;
const watchers = () => [...log.matchAll(/watchers=(\d+)/g)].at(-1)?.[1];
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "dibs-mcp-proto-")); log = "";
	env = { ...process.env as Record<string, string>, DIBS_HOME: join(dir, "home"), DIBS_TRUST: "1", DIBS_SCOPE: "project" };
	for (const k of ["DIBS_SESSION", "DIBS_AGENT", "CLAUDECODE", "AI_AGENT", "PI_CODING_AGENT", "CODEX_THREAD_ID"]) delete env[k];
});
afterEach(() => { child?.kill(); child = undefined; rmSync(dir, { recursive: true, force: true }); });

const client = (mode: "legacy" | { pin: string }) => new Client({ name: "codex", version: "0" }, { versionNegotiation: { mode } });
async function stdio(c: Client) {
	const transport = new StdioClientTransport({ command: "node", args, cwd: dir, env, stderr: "pipe" });
	transport.stderr!.on("data", (b) => { log += b; });
	await c.connect(transport);
}
async function http(c: Client) {
	child = spawn("node", [...args, "--http", "0"], { cwd: dir, env, stdio: ["ignore", "ignore", "pipe"] });
	child.stderr!.on("data", (b) => { log += b; });
	const url = await vi.waitFor(() => /dibs mcp: (\S+)/.exec(log)![1], { timeout: 10_000 });
	await c.connect(new StreamableHTTPClientTransport(new URL(url)));
}

const both = [["2025", "legacy"], ["2026-07-28", { pin: "2026-07-28" }]] as const;

test.each(both)("stdio serves protocol %s with one session and the client's name", async (_v, mode) => {
	const c = client(mode); await stdio(c);
	try {
		const id = /Created task (\S+)/.exec(text(await c.callTool({ name: "todo_create", arguments: { name: "x", description: "" } })))![1];
		for (const status of ["started", "completed"]) expect((await c.callTool({ name: "todo_status", arguments: { id, status } })).isError).toBeFalsy();
		expect(text(await c.callTool({ name: "todo_list", arguments: { query: id } }))).toContain('"created_by":"codex"');
	} finally { await c.close(); }
}, 30_000);

test.each(both)("http serves protocol %s with the client's name", async (v, mode) => {
	const c = client(mode); await http(c);
	try {
		expect(text(await c.callTool({ name: "todo_create", arguments: { name: "x", description: "" } }))).toMatch(/Created task/);
		// A 2025 client names itself only in the handshake, which a stateless server does not keep.
		if (v !== "2025") expect(text(await c.callTool({ name: "todo_list", arguments: { query: "x" } }))).toContain('"created_by":"codex"');
	} finally { await c.close(); }
}, 30_000);

// Not http with 2025: there a cancel is a separate request, which a stateless server cannot match to the call. Disconnecting works, see below.
test.each([["stdio", ...both[0]], ["stdio", ...both[1]], ["http", ...both[1]]] as const)("a cancelled todo_wait stops on the server: %s, protocol %s", async (via, _v, mode) => {
	const c = client(mode); await (via === "stdio" ? stdio : http)(c);
	try {
		const id = /Created task (\S+)/.exec(text(await c.callTool({ name: "todo_create", arguments: { name: "x", description: "" } })))![1];
		const abort = new AbortController();
		const wait = c.callTool({ name: "todo_wait", arguments: { ids: [id], timeout_seconds: 600 } }, { signal: abort.signal }).catch(() => "cancelled");
		await vi.waitFor(() => expect(watchers()).toBe("1"), { timeout: 5000 });
		abort.abort();
		expect(await wait).toBe("cancelled");
		await vi.waitFor(() => expect(watchers()).toBe("0"), { timeout: 5000 });
	} finally { await c.close(); }
}, 30_000);

test("an http client that disconnects stops its todo_wait", async () => {
	const c = client("legacy"); await http(c);
	const id = /Created task (\S+)/.exec(text(await c.callTool({ name: "todo_create", arguments: { name: "x", description: "" } })))![1];
	void c.callTool({ name: "todo_wait", arguments: { ids: [id], timeout_seconds: 600 } }).catch(() => {});
	await vi.waitFor(() => expect(watchers()).toBe("1"), { timeout: 5000 });
	await c.close();
	await vi.waitFor(() => expect(watchers()).toBe("0"), { timeout: 5000 });
}, 30_000);
