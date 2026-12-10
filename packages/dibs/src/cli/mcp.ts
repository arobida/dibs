import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { descriptions as d, listNote, toolArgs } from "../core/tools.ts";
import { addLink, link, resolveLink, settings, storeFile, version } from "../core/store.ts";
import { agentName, ghUser } from "../core/identity.ts";
import { runFile, waitTasks } from "../core/tasks.ts";
import { syncAll } from "../core/adapters/sync-all.ts";
import { panel } from "../core/panel.ts";
import type { Ctx } from "../core/ctx.ts";

export async function serveMcp(ctx: Ctx) {
const session = process.env.DIBS_SESSION ?? randomUUID();
const claim = () => `${session}:${process.pid}`;

// Sync failures go to stderr only; stdout is the protocol.
async function sync() {
	try {
		const s = settings(ctx);
		for (const r of await syncAll(ctx, s, storeFile(ctx, s))) if (r.error) console.error(`${r.name}: sync failed: ${(r.error as Error).message ?? r.error}`);
	} catch (e) { console.error(`sync failed: ${e}`); }
}

async function act(action: string, p: Record<string, any>): Promise<string> {
	if (action === "link") return link(ctx, p.id);
	if (action === "link_add") return await addLink(ctx, p.id, p.file, p.heading);
	if (action === "resolve") return resolveLink(p.url);
	const args = await toolArgs(action, p, { creator: agentName(), claim: claim(), user: () => ghUser(ctx) });
	if (action === "list") await sync();
	const out = await runFile(storeFile(ctx, settings(ctx)), args);
	if (action !== "list") await sync();
	return action === "list" ? listNote(out, p) : out;
}

const Id = z.string().describe(d.id);
const server = new McpServer({ name: "dibs", version });
const tool = (name: string, description: string, inputSchema: z.ZodRawShape, action = name.slice(5)) => server.registerTool(name, { description, inputSchema }, async (params: any) => {
	try { return { content: [{ type: "text" as const, text: await act(action, { ...params }) }] }; }
	catch (e: any) { return { content: [{ type: "text" as const, text: e.message ?? String(e) }], isError: true }; }
});
tool("todo_list", d.list, {
	query: z.union([z.string(), z.array(z.string())]).optional().describe(d.query),
	ready: z.boolean().optional().describe(d.ready),
	human: z.string().optional().describe(d.listHuman),
});
tool("todo_create", d.create, {
	name: z.string().describe(d.name),
	description: z.string().describe(d.description),
	parent: z.string().optional().describe(d.parent),
	blocked_by: z.array(z.string()).optional().describe(d.blockedBy),
	human: z.string().optional().describe(d.createHuman),
	idempotency_key: z.string().optional().describe(d.idempotencyKey),
});
tool("todo_edit", d.edit, {
	id: Id,
	name: z.string().optional().describe(d.newName),
	description: z.string().optional().describe(d.newDescription),
	human: z.string().optional().describe(d.editHuman),
	blocked_by: z.array(z.string()).optional().describe(d.editBlockedBy),
});
tool("todo_status", d.status, {
	id: Id,
	status: z.enum(["started", "completed"]),
	result: z.string().optional().describe(d.result),
	force: z.boolean().optional().describe(d.force),
});
tool("todo_link", d.link, { id: Id });
tool("todo_link_resolve", d.linkResolve, { url: z.string().describe(d.url) }, "resolve");
tool("todo_link_add", d.linkAdd, { id: Id, file: z.string().describe(d.file), heading: z.string().optional().describe(d.heading) });
server.registerTool("todo_panel", {
	description: "Task panel rows for agent UIs (JSON). Not for answering the user: use todo_list.",
	inputSchema: {
		view: z.enum(["current", "project", "completed"]).optional().describe("Panel view; default current"),
		mine: z.array(z.string()).optional().describe("Full ids of tasks this session touched"),
	},
}, async ({ view, mine }: any) => {
	try {
		const tasks = JSON.parse(await runFile(storeFile(ctx, settings(ctx)), ["list"]));
		return { content: [{ type: "text" as const, text: JSON.stringify(panel(tasks, view ?? "current", new Set(mine ?? []))) }] };
	} catch (e: any) { return { content: [{ type: "text" as const, text: e.message ?? String(e) }], isError: true }; }
});
server.registerTool("todo_wait", {
	description: d.wait,
	inputSchema: {
		ids: z.array(z.string()).min(1).describe(d.ids),
		timeout_seconds: z.number().int().min(1).max(3600).optional().describe(d.timeout),
	},
}, async ({ ids, timeout_seconds }: any, extra: any) => {
	const token = extra._meta?.progressToken;
	let n = 0;
	// Progress notifications keep the client's idle timeout from cutting a long wait off.
	const beat = token === undefined ? undefined : setInterval(() => { extra.sendNotification({ method: "notifications/progress", params: { progressToken: token, progress: ++n, message: "waiting" } }).catch(() => {}); }, 60_000);
	try {
		const r = await waitTasks(storeFile(ctx, settings(ctx)), ids, { timeoutMs: (timeout_seconds ?? 600) * 1000, signal: extra.signal });
		return { content: [{ type: "text" as const, text: JSON.stringify(r) }] };
	} catch (e: any) { return { content: [{ type: "text" as const, text: e.message ?? String(e) }], isError: true }; }
	finally { clearInterval(beat); }
});

await server.connect(new StdioServerTransport());
}
