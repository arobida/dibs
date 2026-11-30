import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { listNote, toolArgs } from "../core/tools.ts";
import { addLink, link, resolveLink, settings, storeFile, version } from "../core/store.ts";
import { agentName, ghUser } from "../core/identity.ts";
import { runFile, waitTasks } from "../core/tasks.ts";
import { syncAll } from "../core/adapters/sync-all.ts";
import { panel } from "../core/panel.ts";
import type { Ctx } from "../core/ctx.ts";

export async function serveMcp(ctx: Ctx) {
const claim = () => `${ctx.sessionId()}:${process.pid}`;

// Sync failures go to stderr only; stdout is the protocol.
async function sync() {
	try {
		const s = settings(ctx);
		for (const r of await syncAll(ctx, s, storeFile(ctx, s))) if (r.error) console.error(`${r.name}: sync failed: ${(r.error as Error).message ?? r.error}`);
	} catch (e) { console.error(`sync failed: ${e}`); }
}

async function act(action: string, p: Record<string, any>): Promise<string> {
	if (action === "link") return link(ctx, p.id);
	if (action === "link_add") return addLink(ctx, p.id, p.file, p.heading);
	if (action === "resolve") return resolveLink(p.url);
	const args = await toolArgs(action, p, { creator: agentName(), claim: claim(), user: () => ghUser(ctx) });
	if (action === "list") await sync();
	const out = await runFile(storeFile(ctx, settings(ctx)), args);
	if (action !== "list") await sync();
	return action === "list" ? listNote(out, p) : out;
}

const Id = z.string().describe("Task id, or any unique prefix (e.g. a1b2c3 for proj-a1b2c3)");
const server = new McpServer({ name: "dibs", version });
const tool = (name: string, description: string, inputSchema: z.ZodRawShape, action = name.slice(5)) => server.registerTool(name, { description, inputSchema }, async (params: any) => {
	try { return { content: [{ type: "text" as const, text: await act(action, { ...params }) }] }; }
	catch (e: any) { return { content: [{ type: "text" as const, text: e.message ?? String(e) }], isError: true }; }
});
tool("todo_list", "List tasks as a JSON array, or a sentence saying why when nothing matches. ready: true lists only open, unclaimed, unblocked tasks. Ids are short and project-prefixed (e.g. proj-a1b2c3).", {
	query: z.union([z.string(), z.array(z.string())]).optional().describe("Case-insensitive text to match in task id, name or description; an array matches tasks matching any item. Plain text: no OR/AND syntax"),
	ready: z.boolean().optional().describe("Only tasks ready to work on"),
	human: z.string().optional().describe("Only tasks for this GitHub user; \"me\" for the current user"),
});
tool("todo_create", "Create a task. Returns its id.", {
	name: z.string().describe("Task name, one line"),
	description: z.string().describe("Task details; \"\" if none"),
	parent: z.string().optional().describe("Id of an existing task to nest under"),
	blocked_by: z.array(z.string()).optional().describe("Ids (or unique prefixes) of tasks that must complete first"),
});
tool("todo_edit", "Change a task. Give only the fields to change; at least one is required.", {
	id: Id,
	name: z.string().optional().describe("New task name"),
	description: z.string().optional().describe("New task details"),
	human: z.string().optional().describe("GitHub user in the loop; \"me\" for the current user; \"\" clears it"),
	blocked_by: z.array(z.string()).optional().describe("Replaces the blocker list; [] clears it"),
});
tool("todo_status", "Start or complete a task. Starting claims it for this session.", {
	id: Id,
	status: z.enum(["started", "completed"]),
	result: z.string().optional().describe("Only with completed: what was done (default: Completed)"),
	force: z.boolean().optional().describe("Only for the session that created the task: override another live session's claim, or start despite open blockers"),
});
tool("todo_link", "Get a Markdown dibs:// link to a task, for use in notes or other projects.", { id: Id });
tool("todo_link_resolve", "Read the task behind a dibs:// link, from any project.", { url: z.string().describe("A dibs://<project-id>/<task-id> link") }, "resolve");
tool("todo_link_add", "Write a Markdown dibs:// link to a task into a Markdown file as a list item. Use this instead of typing a dibs:// URL yourself.", { id: Id, file: z.string().describe("Markdown file path, relative to the project folder; created if missing"), heading: z.string().optional().describe("Add the link at the end of this heading's section (e.g. \"Handoff\"); default: end of file") });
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
	description: "Block until the given tasks are completed (e.g. your blockers), instead of polling todo_list. Returns completed tasks with their results and any ids still open when it times out; call again to keep waiting.",
	inputSchema: {
		ids: z.array(z.string()).min(1).describe("Task ids (or unique prefixes) to wait for"),
		timeout_seconds: z.number().int().min(1).max(3600).optional().describe("Give up after this many seconds (default 600)"),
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
