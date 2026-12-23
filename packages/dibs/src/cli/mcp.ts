import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { CLIENT_INFO_META_KEY, createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createMcpHonoApp } from "@modelcontextprotocol/hono";
import { serve } from "@hono/node-server";
import { type } from "arktype";
import { descriptions as d, hints, runTool } from "../core/tools.ts";
import { openStore, version } from "../core/store.ts";
import { agentName } from "../core/identity.ts";
import { agentFromClient } from "../core/agent-verification.ts";
import { listTasks } from "../core/tasks.ts";
import { syncAll } from "../core/adapters/sync-all.ts";
import { panel } from "../core/panel.ts";
import { LiveTasks } from "../core/live.ts";
import type { Ctx } from "../core/ctx.ts";
import type { Task } from "../core/todo.ts";

export async function serveMcp(ctx: Ctx, opts: { port?: number } = {}) {
// Sync failures go to stderr only; stdout is the protocol.
async function sync() {
	try {
		const { file, settings: s } = openStore(ctx);
		for (const r of await syncAll(ctx, s, file)) if (r.error) console.error(`${r.name}: sync failed: ${(r.error as Error).message ?? r.error}`);
	} catch (e) { console.error(`sync failed: ${String(e)}`); }
}

// A field with its description for the model; `expected` keeps the type in error messages, where arktype would print the description.
const F = (def: any, description: string) => { const t = type(def as "unknown"); return t.configure({ description, expected: t.description }); };
const S = (desc: string) => F("string", desc);
// Models fill unused fields with null, so null means not given. The advertised schema stays free of null.
const input = (shape: Record<string, any>) => {
	const std = type(shape)["~standard"];
	return { "~standard": { ...std, validate: (v: unknown) => std.validate(v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null)) : v) } };
};
const Id = S(d.id);
function createServer() {
const session = process.env.DIBS_SESSION ?? randomUUID();
const claim = () => `${session}:${process.pid}`;
async function act(server: McpServer, action: string, p: Record<string, any>, c: any, signal?: AbortSignal): Promise<string> {
	// Each HTTP request is a new session, so a claim made here could never be completed by the same client.
	if (action === "status" && opts.port !== undefined && !process.env.DIBS_SESSION) throw new Error("todo_status over HTTP needs DIBS_SESSION: start the server with DIBS_SESSION set (clients then share that owner), or use stdio");
	// clientInfo is self-reported: a label only, never used for permissions.
	// The SDK lifts the per-request `_meta` envelope (stateless clients) onto `mcpReq.envelope`.
	const metaName = c.mcpReq.envelope?.[CLIENT_INFO_META_KEY]?.name;
	const clientName = server.server.getClientVersion()?.name ?? (typeof metaName === "string" ? metaName : undefined);
	const creator = process.env.DIBS_AGENT || agentFromClient(clientName) || agentName();
	return (await runTool(ctx, action, p, { creator, claim: claim(), sync, signal })).text;
}

const server = new McpServer({ name: "dibs", version });
const tool = (name: string, description: string, shape: Record<string, any>, action = name.slice(5)) => server.registerTool(name, { description, annotations: hints[name], inputSchema: input(shape) }, async (params: any, c: any) => {
	try { return { content: [{ type: "text" as const, text: await act(server, action, { ...params }, c) }] }; }
	catch (e: any) { return { content: [{ type: "text" as const, text: e.message ?? String(e) }], isError: true }; }
});
tool("todo_list", d.list, {
	"query?": F("string | string[]", d.query),
	"ready?": F("boolean", d.ready),
	"open?": F("boolean", d.open),
	"human?": S(d.listHuman),
});
tool("todo_create", d.create, {
	name: S(d.name),
	description: S(d.description),
	"parent?": S(d.parent),
	"blocked_by?": F("string[]", d.blockedBy),
	"human?": S(d.createHuman),
	"idempotency_key?": S(d.idempotencyKey),
});
tool("todo_edit", d.edit, {
	id: Id,
	"name?": S(d.newName),
	"description?": S(d.newDescription),
	"human?": S(d.editHuman),
	"blocked_by?": F("string[]", d.editBlockedBy),
});
tool("todo_status", d.status, {
	id: Id,
	status: type("'started' | 'completed'"),
	"result?": S(d.result),
	"force?": F("boolean", d.force),
});
tool("todo_link", d.link, { id: Id });
tool("todo_link_resolve", d.linkResolve, { url: S(d.url) }, "resolve");
tool("todo_link_add", d.linkAdd, { id: Id, file: S(d.file), "heading?": S(d.heading) });
server.registerTool("todo_panel", {
	annotations: hints.todo_panel,
	description: "Task panel rows for agent UIs (JSON). Not for answering the user: use todo_list.",
	inputSchema: input({
		"view?": F("'current' | 'project' | 'completed'", "Panel view; default current"),
		"mine?": F("string[]", "Full ids of tasks this session touched"),
		"since?": F("string", "The last reply. While it is still current, the call waits up to 10 seconds for a change"),
	}),
}, async ({ view, mine, since }: any, c: any) => {
	let live: LiveTasks | undefined;
	try {
		const { file } = openStore(ctx);
		const render = (tasks: Task[]) => JSON.stringify(panel(tasks, view ?? "current", new Set(mine ?? [])));
		if (since === undefined) return { content: [{ type: "text" as const, text: render(listTasks(file)) }] };
		live = new LiveTasks(file);
		// The abort (timeout or client gone) only ends the wait.
		if (render(live.tasks) === since) await once(live, "change", { signal: AbortSignal.any([c.mcpReq.signal, AbortSignal.timeout(10_000)]) }).catch(() => {});
		if (live.error) throw live.error;
		return { content: [{ type: "text" as const, text: render(live.tasks) }] };
	} catch (e: any) { return { content: [{ type: "text" as const, text: e.message ?? String(e) }], isError: true }; }
	finally { live?.close(); }
});
server.registerTool("todo_wait", {
	annotations: hints.todo_wait,
	description: d.wait,
	inputSchema: input({
		ids: F("string[] >= 1", d.ids),
		"timeout_seconds?": F("1 <= number.integer <= 3600", d.timeout),
	}),
}, async ({ ids, timeout_seconds }: any, c: any) => {
	const token = c.mcpReq._meta?.progressToken;
	let n = 0;
	// Progress notifications keep the client's idle timeout from cutting a long wait off.
	const beat = token === undefined ? undefined : setInterval(() => { c.mcpReq.notify({ method: "notifications/progress", params: { progressToken: token, progress: ++n, message: "waiting" } }).catch(() => {}); }, 60_000);
	try {
		return { content: [{ type: "text" as const, text: await act(server, "wait", { ids, timeout_seconds }, c, c.mcpReq.signal) }] };
	} catch (e: any) { return { content: [{ type: "text" as const, text: e.message ?? String(e) }], isError: true }; }
	finally { clearInterval(beat); }
});

return server;
}

// The SDK's entry points serve both the 2025 and the 2026-07-28 protocol from one factory.
if (opts.port === undefined) { serveStdio(createServer); return; }
const app = createMcpHonoApp(); // checks Host and Origin
// Stateless: a fresh server per request, closed when the client disconnects.
// shortcut: a 2025 client's cancel is a separate request that cannot be matched to its call, so that call runs until disconnect or timeout; add sessions if a client needs it.
const handler = createMcpHandler(createServer);
app.all("/mcp", (c) => handler.fetch(c.req.raw, { parsedBody: (c as any).get("parsedBody") }));
serve({ fetch: app.fetch, port: opts.port, hostname: "127.0.0.1" }, (i: { port: number }) => console.error(`dibs mcp: http://127.0.0.1:${i.port}/mcp`));
}
