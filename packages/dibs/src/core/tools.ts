import { checkName, type Task } from "./todo.ts";
import { addLink, link, openStore, resolveLink } from "./store.ts";
import { ghUser } from "./identity.ts";
import { completeTask, createTask, editTask, listTasks, readyTasks, startTask, waitTasks } from "./tasks.ts";
import { formatResult } from "./format.ts";
import type { Ctx } from "./ctx.ts";

// Tool and parameter descriptions shared by the MCP server (arktype) and the Pi extension (typebox).
export const descriptions = {
	list: "List tasks as a JSON array, or a sentence saying why when nothing matches. ready: true lists only open, unclaimed, unblocked tasks. Ids are short and project-prefixed (e.g. proj-a1b2c3). A list over 50 KB is cut and ends with an {omitted, note} object.",
	create: "Create a task. Returns its id.",
	edit: "Change a task. Give only the fields to change; at least one is required.",
	status: "Start or complete a task. Starting claims it for this session.",
	link: "Get a Markdown dibs:// link to a task, for use in notes or other projects.",
	linkResolve: "Read the task behind a dibs:// link, from any project.",
	linkAdd: "Write a Markdown dibs:// link to a task into a Markdown file as a list item. Use this instead of typing a dibs:// URL yourself.",
	wait: "Block until the given tasks are completed (e.g. your blockers), instead of polling todo_list. Returns completed tasks with their results and any ids still open when it times out; call again to keep waiting.",
	id: "Task id, or any unique prefix (e.g. a1b2c3 for proj-a1b2c3)",
	query: "Case-insensitive text to match in task id, name or description; an array matches tasks matching any item. Plain text: no OR/AND syntax",
	ready: "Only tasks ready to work on",
	open: "Only tasks not completed; pass open: true when looking for work",
	listHuman: "Only tasks for this GitHub user; \"me\" for the current user",
	name: "Task name, one line",
	description: "Task details; \"\" if none",
	parent: "Id of an existing task to nest under",
	blockedBy: "Ids (or unique prefixes) of tasks that must complete first",
	newName: "New task name",
	newDescription: "New task details",
	createHuman: "Set only when the user asks for a task for a person (a decision or goal), not for agent work; GitHub user, \"me\" for the current user",
	idempotencyKey: "Retry-safe key: a repeat create with the same key returns the existing task instead of a duplicate",
	editHuman: "GitHub user in the loop; \"me\" for the current user; \"\" clears it",
	editBlockedBy: "Replaces the blocker list; [] clears it",
	result: "Only with completed: what was done (default: Completed)",
	force: "Only for the session that created the task: override another live session's claim, or start despite open blockers",
	url: "A dibs://<project-id>/<task-id> link",
	file: "Markdown file path, relative to the project folder; created if missing",
	heading: "Add the link at the end of this heading's section (e.g. \"Handoff\"); default: end of file",
	ids: "Task ids (or unique prefixes) to wait for",
	timeout: "Give up after this many seconds (default 600)",
};

// What each tool may do, as MCP tool annotations; Pi uses the same names. A client assumes the worst of a missing hint.
const reads = { readOnlyHint: true, openWorldHint: false };
const adds = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const overwrites = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };
export const hints: Record<string, { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: boolean }> = {
	todo_list: { ...adds, idempotentHint: true }, // not read-only: it syncs the enabled adapters first
	todo_create: adds,
	todo_edit: overwrites,
	todo_status: overwrites, // force can take a claim or replace a result
	todo_link: reads,
	todo_link_resolve: reads,
	todo_link_add: adds,
	todo_wait: reads,
	todo_panel: reads,
};

const queries = (q: unknown): string[] => (Array.isArray(q) ? q : [q]).filter((x): x is string => typeof x === "string" && x.trim() !== "");

// An empty list result as a sentence, so an agent doesn't read [] as "those tasks don't exist" without knowing why.
export function listNote(out: string, params: Record<string, any>): string {
	if (out.trim() !== "[]") return out;
	const q = queries(params.query), filters = [...(params.ready ? ["ready (open, unclaimed, unblocked)"] : []), ...(params.open ? ["open (not completed)"] : []), ...(params.human != null && params.human !== "" ? [`human ${JSON.stringify(params.human)}`] : [])];
	if (!q.length && !filters.length) return "No tasks in this store yet.";
	const what = [...(q.length ? [`query ${q.map((x) => JSON.stringify(x)).join(" or ")}`] : []), ...filters].join(", ");
	return `No tasks match ${what}. A query is case-insensitive plain text matched against each task's id, name and description; pass an array to match any of several (e.g. ["proj-a1b2c3", "proj-d4e5f6"]). Words like OR are matched literally.`;
}

// Whole tasks as a JSON array of at most about 50 KB, the most Pi lets a tool return. Tasks that do not fit are counted in a last {omitted, note} object.
export function listText(tasks: Task[]): string {
	const rows = tasks.map((t) => JSON.stringify(t));
	let size = 0;
	const fit = rows.findIndex((row) => (size += Buffer.byteLength(row) + 1) > 50_000);
	if (fit >= 0) rows.splice(fit, Infinity, JSON.stringify({ omitted: tasks.length - fit, note: "List cut at 50 KB. Narrow it with query, open: true or ready: true. The CLI prints every task: dibs list --json" }));
	return `[${rows.join(",")}]`;
}

export type ToolOpts = { creator: string; claim: string; sync: () => Promise<void>; signal?: AbortSignal };

// The tool flow shared by the MCP server and the Pi extension: clean params, sync, call the typed API, sync after a change.
export async function runTool(ctx: Ctx, action: string, params: Record<string, any>, o: ToolOpts): Promise<{ text: string; task?: Task }> {
	if (action === "link") return { text: link(ctx, params.id) };
	if (action === "link_add") return { text: await addLink(ctx, params.id, params.file, params.heading) };
	if (action === "resolve") return { text: resolveLink(params.url, ctx) };
	const file = openStore(ctx).file;
	if (action === "wait") return { text: JSON.stringify(await waitTasks(file, params.ids, { timeoutMs: (params.timeout_seconds ?? 600) * 1000, signal: o.signal })) };
	const p = { ...params };
	// Models fill unused fields with "" or null; both mean not given. human "" is real: it clears the assignee.
	for (const k of Object.keys(p)) if (p[k] === null || (p[k] === "" && k !== "human" && !(k === "description" && action === "edit"))) delete p[k];
	const { id, name, description, parent, result, force, query } = p;
	const user = () => ghUser(ctx);
	const human = p.human === "me" ? await user() ?? (() => { throw new Error("Cannot resolve \"me\": set DIBS_USER or git config github.user"); })() : p.human;
	const blockedBy: string[] | undefined = Array.isArray(p.blocked_by) ? p.blocked_by : p.blocked_by === undefined ? undefined : String(p.blocked_by).split(",").filter(Boolean);
	if (action === "edit" && name === undefined && description === undefined && blockedBy === undefined && human === undefined) throw new Error("todo_edit needs at least one of name, description, blocked_by, human");
	if (name !== undefined) checkName(name);
	if (action === "list") {
		await o.sync();
		// An array query matches tasks that match any of its items; each item is plain text, not search syntax.
		const filter = { query: queries(query), human: human || undefined };
		const tasks = (p.ready ? readyTasks : listTasks)(file, filter);
		return { text: listNote(listText(p.open ? tasks.filter((t) => !t.completed) : tasks), p) };
	}
	const who = { claim: o.claim, force: !!force };
	let r;
	if (action === "create") r = await createTask(file, { name, description, parent, blockedBy, createdBy: o.creator, claim: o.claim, human: human || undefined, idempotencyKey: p.idempotency_key });
	else if (action === "edit") r = await editTask(file, id, { name, description, human, blockedBy });
	else if (action !== "status") throw new Error(`Unknown action: ${action}`);
	else if (p.status === "completed") r = await completeTask(file, id, { ...who, result: result || "Completed", completedBy: o.creator });
	else if (result !== undefined) throw new Error("result is only for status completed");
	else r = await startTask(file, id, who);
	await o.sync();
	return { text: formatResult(r, false), task: r.task };
}
