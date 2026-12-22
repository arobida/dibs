import { randomUUID } from "node:crypto";
import { CLIENT_INFO_META_KEY, McpServer, WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createMcpHonoApp, localhostHostValidation } from "@modelcontextprotocol/hono";
import { serve } from "@hono/node-server";
import { type } from "arktype";
import { descriptions as d, runTool } from "../core/tools.ts";
import { openStore, version } from "../core/store.ts";
import { agentName } from "../core/identity.ts";
import { agentFromClient } from "../core/agent-verification.ts";
import { listTasks } from "../core/tasks.ts";
import { syncAll } from "../core/adapters/sync-all.ts";
import { panel } from "../core/panel.ts";
import type { Ctx } from "../core/ctx.ts";

export async function serveMcp(ctx: Ctx, opts: { port?: number } = {}) {
// Sync failures go to stderr only; stdout is the protocol.
async function sync() {
	try {
		const { file, settings: s } = openStore(ctx);
		for (const r of await syncAll(ctx, s, file)) if (r.error) console.error(`${r.name}: sync failed: ${(r.error as Error).message ?? r.error}`);
	} catch (e) { console.error(`sync failed: ${e}`); }
}

const S = (desc: string) => type("string").describe(desc);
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
const tool = (name: string, description: string, shape: Record<string, any>, action = name.slice(5)) => server.registerTool(name, { description, inputSchema: type(shape) }, async (params: any, c: any) => {
	try { return { content: [{ type: "text" as const, text: await act(server, action, { ...params }, c) }] }; }
	catch (e: any) { return { content: [{ type: "text" as const, text: e.message ?? String(e) }], isError: true }; }
});
tool("todo_list", d.list, {
	"query?": type("string | string[]").describe(d.query),
	"ready?": type("boolean").describe(d.ready),
	"open?": type("boolean").describe(d.open),
	"human?": S(d.listHuman),
});
tool("todo_create", d.create, {
	name: S(d.name),
	description: S(d.description),
	"parent?": S(d.parent),
	"blocked_by?": type("string[]").describe(d.blockedBy),
	"human?": S(d.createHuman),
	"idempotency_key?": S(d.idempotencyKey),
});
tool("todo_edit", d.edit, {
	id: Id,
	"name?": S(d.newName),
	"description?": S(d.newDescription),
	"human?": S(d.editHuman),
	"blocked_by?": type("string[]").describe(d.editBlockedBy),
});
tool("todo_status", d.status, {
	id: Id,
	status: type("'started' | 'completed'"),
	"result?": S(d.result),
	"force?": type("boolean").describe(d.force),
});
tool("todo_link", d.link, { id: Id });
tool("todo_link_resolve", d.linkResolve, { url: S(d.url) }, "resolve");
tool("todo_link_add", d.linkAdd, { id: Id, file: S(d.file), "heading?": S(d.heading) });
server.registerTool("todo_panel", {
	description: "Task panel rows for agent UIs (JSON). Not for answering the user: use todo_list.",
	inputSchema: type({
		"view?": type("'current' | 'project' | 'completed'").describe("Panel view; default current"),
		"mine?": type("string[]").describe("Full ids of tasks this session touched"),
	}),
}, async ({ view, mine }: any) => {
	try {
		const tasks = listTasks(openStore(ctx).file);
		return { content: [{ type: "text" as const, text: JSON.stringify(panel(tasks, view ?? "current", new Set(mine ?? []))) }] };
	} catch (e: any) { return { content: [{ type: "text" as const, text: e.message ?? String(e) }], isError: true }; }
});
server.registerTool("todo_wait", {
	description: d.wait,
	inputSchema: type({
		ids: type("string[] >= 1").describe(d.ids),
		"timeout_seconds?": type("1 <= number.integer <= 3600").describe(d.timeout),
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

if (opts.port === undefined) { await createServer().connect(new StdioServerTransport()); return; }
const app = createMcpHonoApp();
app.use("*", localhostHostValidation());
app.all("/mcp", async (c) => {
	// Stateless: a fresh server and transport per request.
	const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
	await createServer().connect(transport);
	return transport.handleRequest(c.req.raw, { parsedBody: (c as any).get("parsedBody") });
});
serve({ fetch: app.fetch, port: opts.port, hostname: "127.0.0.1" }, (i: { port: number }) => console.error(`dibs mcp: http://127.0.0.1:${i.port}/mcp`));
}
