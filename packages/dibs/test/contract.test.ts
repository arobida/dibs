import { expect, test } from "vite-plus/test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { runFile } from "../src/core/tasks.ts";

// Golden contract for every runFile action and every todo_* MCP tool: pins reply text before refactors.
// Ids, timestamps, dates, pids and temp paths are normalized so snapshots are stable.
function normalizer(dir: string) {
	const ids = new Map<string, string>();
	return (s: string) => s
		.split(dir).join("<TMP>")
		.replace(/\b[a-z0-9]{1,4}-[0-9a-f]{6}\b/g, (m) => { if (!ids.has(m)) ids.set(m, `ID${ids.size + 1}`); return ids.get(m)!; })
		.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<UUID>")
		.replace(/line-[0-9a-f]{12}/g, "line-<HASH>")
		.replace(/\d{4}-\d{2}-\d{2}T[0-9:.%A]+Z/g, "<TS>")
		.replace(/\d{4}-\d{2}-\d{2}/g, "<DATE>")
		.replace(/(sess[AB]|mcp-contract):\d+/g, "$1:<PID>");
}

test("runFile reply contract", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-contract-"));
	const file = join(dir, "proj.todos.jsonl");
	const norm = normalizer(dir);
	const out: string[] = [];
	const run = async (...args: string[]) => {
		let r: string;
		try { r = await runFile(file, args); } catch (e: any) { r = `ERROR ${e.constructor.name}: ${e.message}`; }
		out.push(`$ ${norm(args.map((a) => (a.startsWith("{") ? a : a)).join(" "))}\n${norm(r)}`);
		return r;
	};
	const id = async (...args: string[]) => /proj-[0-9a-f]{6}/.exec(await run(...args))![0];
	const A = `sessA:${process.pid}`, B = `sessB:${process.pid}`;
	try {
		await run("list"); await run("ready");
		const a = await id("create", "alpha", "--description", "first", "--created-by", "tester", "--claim", A, "--human", "bob", "--idempotency-key", "k1", "--json");
		await run("create", "alpha", "--idempotency-key", "k1");
		await run("create", "alpha", "--idempotency-key", "k1", "--json");
		const b = await id("create", "beta", "--parent", a, "--blocked-by", a, "--claim", A);
		await run("create", "bad\nname"); await run("create", "x", "--parent", "nope"); await run("create", "x", "--blocked-by", "nope");
		await run("list", "--json"); await run("list", "--query", "ALPHA", "--query", "zzz"); await run("list", "--human", "bob"); await run("ready"); await run("ready", "--query", "beta");
		// blocked, claimed, force refused/allowed
		await run("start", b, "--claim", B); await run("start", b, "--claim", A, "--force"); await run("start", b, "--claim", A, "--force", "--json");
		await run("start", a, "--claim", A); await run("start", a, "--claim", A); await run("start", a, "--claim", A, "--json");
		await run("start", a, "--claim", B); await run("start", a, "--claim", B, "--force"); await run("start", a, "--claim", A, "--force", "--json");
		await run("start", a); await run("start", a, "--json"); await run("start", "nope");
		await run("edit", a, "--name", "alpha2", "--description", "d2", "--human", "carol");
		await run("edit", a, "--name", "alpha2", "--json"); await run("edit", a, "--human", "", "--blocked-by", b); await run("edit", a, "--blocked-by", "", "--json");
		await run("edit", a, "--name", ""); await run("edit", "nope", "--name", "x");
		await run("complete", b, "--claim", A, "--result", "done b"); await run("complete", b, "--claim", A, "--json");
		await run("complete", b, "--claim", A, "--force", "--result", "again");
		await run("complete", a, "--claim", B); await run("complete", a, "--claim", A, "--json"); await run("complete", a, "--claim", A);
		await run("ready"); await run("list");
		await run("release", "--claim", A);
		const t = await id("create", "gamma", "--claim", A); await run("start", t, "--claim", A); await run("release", "--claim", A); await run("list", "--query", t);
		await run("import", "(A) 2020-01-02 imported one +p @c dibsid:proj-aaaaaa\nx 2020-01-03 2020-01-02 imported two dibsid:proj-bbbbbb\n");
		await run("import", "plain line dibsid:proj-aaaaaa\n"); await run("import", "x"); await run("import", "");
		await run("export"); await run("list");
		await run("put", JSON.stringify({ id: "proj-cccccc", name: "put one", completed: false }));
		await run("put", JSON.stringify({ id: "proj-cccccc", description: "merged", completed: true }), JSON.stringify({ name: "put one" }));
		await run("put", JSON.stringify({ id: "proj-cccccc", name: "stomp" }), JSON.stringify({ name: "other" }));
		await run("put", JSON.stringify({ id: "proj-dddddd", name: "kid", parent: "proj-zzzzzz" }));
		await run("bogus", "x"); await run("export"); await run("list");
	} finally { rmSync(dir, { recursive: true, force: true }); }
	expect(out.join("\n\n") + "\n").toMatchSnapshot();
}, 30000);

test("runFile reply contract: corrupt file", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-contract-"));
	const file = join(dir, "proj.todos.jsonl");
	try {
		writeFileSync(file, "{\"id\":\"proj-aaaaaa\",\"name\":\"ok\",\"completed\":false,\"started_at\":null}\nnot json\n");
		const msg = async (...a: string[]) => { try { return await runFile(file, a); } catch (e: any) { return e.message; } };
		expect([await msg("list"), await msg("create", "x")]).toMatchSnapshot();
	} finally { rmSync(dir, { recursive: true, force: true }); }
});

test("mcp tools/call reply contract", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-contract-"));
	const client = new Client({ name: "test", version: "0" });
	await client.connect(new StdioClientTransport({
		command: "node", args: [join(import.meta.dirname, "../src/cli/index.ts"), "mcp"], cwd: dir,
		env: { ...process.env as Record<string, string>, DIBS_HOME: dir, DIBS_TRUST: "1", DIBS_SCOPE: "project", DIBS_SESSION: "mcp-contract", DIBS_USER: "tester", DIBS_AGENT: "claude-code" },
	}));
	const norm = normalizer(dir);
	const out: string[] = [];
	const call = async (name: string, args: Record<string, unknown>) => {
		const r: any = await client.callTool({ name, arguments: args });
		out.push(`$ ${name} ${norm(JSON.stringify(args))}${r.isError ? " [isError]" : ""}\n${norm(r.content[0].text)}`);
		return r.content[0].text as string;
	};
	const id = async (n: string, a: Record<string, unknown>) => /\b[a-z0-9]{1,4}-[0-9a-f]{6}\b/.exec(await call(n, a))![0];
	try {
		await call("todo_list", {});
		const a = await id("todo_create", { name: "alpha", description: "first", human: "bob", idempotency_key: "k1" });
		await call("todo_create", { name: "alpha", description: "", idempotency_key: "k1" });
		const b = await id("todo_create", { name: "beta", description: "", parent: a, blocked_by: [a] });
		await call("todo_create", { name: "bad\nname", description: "" }); await call("todo_create", { name: "x", description: "", parent: "nope" });
		await call("todo_list", {}); await call("todo_list", { ready: true }); await call("todo_list", { query: ["ALPHA", "zzz"] }); await call("todo_list", { query: "nomatch" }); await call("todo_list", { human: "bob" }); await call("todo_list", { human: "me" });
		await call("todo_status", { id: b, status: "started" }); await call("todo_status", { id: b, status: "started", force: true });
		await call("todo_status", { id: a, status: "started" }); await call("todo_status", { id: a, status: "started" }); await call("todo_status", { id: "nope", status: "started" });
		await call("todo_edit", { id: a, name: "alpha2", description: "d2", human: "carol" }); await call("todo_edit", { id: a, name: "alpha2" }); await call("todo_edit", { id: a, blocked_by: [b] }); await call("todo_edit", { id: a, blocked_by: [] }); await call("todo_edit", { id: a });
		await call("todo_status", { id: b, status: "completed", result: "done b" }); await call("todo_status", { id: b, status: "completed" }); await call("todo_status", { id: a, status: "completed" });
		await call("todo_list", { ready: true }); await call("todo_list", {});
		await call("todo_link", { id: a }); await call("todo_link_resolve", { url: "dibs://nope/nope" });
		await call("todo_wait", { ids: [a], timeout_seconds: 1 }); await call("todo_wait", { ids: ["nope"], timeout_seconds: 1 });
		await call("todo_panel", { view: "project" });
		await call("todo_link_add", { id: a, file: "notes.md" }); await call("todo_link_add", { id: a, file: "notes.md", heading: "Handoff" });
	} finally { await client.close(); rmSync(dir, { recursive: true, force: true }); }
	expect(out.join("\n\n") + "\n").toMatchSnapshot();
}, 60000);
