import { checkName } from "./todo.ts";

// Tool and parameter descriptions shared by the MCP server (zod) and the Pi extension (typebox).
export const descriptions = {
	list: "List tasks as a JSON array, or a sentence saying why when nothing matches. ready: true lists only open, unclaimed, unblocked tasks. Ids are short and project-prefixed (e.g. proj-a1b2c3).",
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
	listHuman: "Only tasks for this GitHub user; \"me\" for the current user",
	name: "Task name, one line",
	description: "Task details; \"\" if none",
	parent: "Id of an existing task to nest under",
	blockedBy: "Ids (or unique prefixes) of tasks that must complete first",
	newName: "New task name",
	newDescription: "New task details",
	createHuman: "GitHub user in the loop; \"me\" for the current user; default: the current user",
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

const queries = (q: unknown): string[] => (Array.isArray(q) ? q : [q]).filter((x): x is string => typeof x === "string" && x.trim() !== "");

// An empty list result as a sentence, so an agent doesn't read [] as "those tasks don't exist" without knowing why.
export function listNote(out: string, params: Record<string, any>): string {
	if (out.trim() !== "[]") return out;
	const q = queries(params.query), filters = [...(params.ready ? ["ready (open, unclaimed, unblocked)"] : []), ...(params.human != null && params.human !== "" ? [`human ${JSON.stringify(params.human)}`] : [])];
	if (!q.length && !filters.length) return "No tasks in this store yet.";
	const what = [...(q.length ? [`query ${q.map((x) => JSON.stringify(x)).join(" or ")}`] : []), ...filters].join(", ");
	return `No tasks match ${what}. A query is case-insensitive plain text matched against each task's id, name and description; pass an array to match any of several (e.g. ["proj-a1b2c3", "proj-d4e5f6"]). Words like OR are matched literally.`;
}

// Shared by the MCP server and the Pi extension: tool params -> runFile args for list/create/edit/status.
export async function toolArgs(action: string, params: Record<string, any>, o: { creator: string; claim: string; user: () => Promise<string | undefined> }): Promise<string[]> {
	const p = { ...params };
	// Models fill unused fields with "" or null; both mean not given. human "" is real: it clears the assignee.
	for (const k of Object.keys(p)) if (p[k] === null || (p[k] === "" && k !== "human" && !(k === "description" && action === "edit"))) delete p[k];
	const { id, name, description, parent, result, force, query } = p;
	const human = p.human === "me" ? await o.user() ?? (() => { throw new Error("Cannot resolve \"me\": set DIBS_USER or git config github.user"); })() : p.human;
	const blocked_by = Array.isArray(p.blocked_by) ? p.blocked_by.join(",") : p.blocked_by;
	if (action === "edit" && name === undefined && description === undefined && blocked_by === undefined && human === undefined) throw new Error("todo_edit needs at least one of name, description, blocked_by, human");
	if (name !== undefined) checkName(name);
	let args: string[];
	// An array query matches tasks that match any of its items; each item is plain text, not search syntax.
	if (action === "list") args = [...[p.ready ? "ready" : "list", ...queries(query).flatMap((q) => ["--query", q])], ...(human ? ["--human", human] : [])];
	else if (action === "create") args = ["create", name, ...(description !== undefined ? ["--description", description] : []), ...(parent ? ["--parent", parent] : []), ...(blocked_by !== undefined ? ["--blocked-by", blocked_by] : []), "--created-by", o.creator, "--claim", o.claim, "--human", human || (await o.user() ?? ""), ...(p.idempotency_key !== undefined ? ["--idempotency-key", p.idempotency_key] : [])];
	else if (action === "edit") args = ["edit", id, ...(name !== undefined ? ["--name", name] : []), ...(description !== undefined ? ["--description", description] : []), ...(blocked_by !== undefined ? ["--blocked-by", blocked_by] : []), ...(human !== undefined ? ["--human", human] : [])];
	else if (p.status === "completed") args = ["complete", id, "--result", result || "Completed", "--claim", o.claim, "--completed-by", o.creator];
	else if (result !== undefined) throw new Error("result is only for status completed");
	else args = ["start", id, "--claim", o.claim];
	if (force && action === "status") args.push("--force");
	return args;
}
