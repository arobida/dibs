import { checkName } from "./todo.ts";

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
	for (const k of Object.keys(p)) if (p[k] === null || (p[k] === "" && k !== "human")) delete p[k];
	const { id, name, description, parent, result, force, query } = p;
	const human = p.human === "me" ? await o.user() ?? "" : p.human;
	const blocked_by = Array.isArray(p.blocked_by) ? p.blocked_by.join(",") : p.blocked_by;
	if (action === "edit" && name === undefined && description === undefined && blocked_by === undefined && human === undefined) throw new Error("todo_edit needs at least one of name, description, blocked_by, human");
	if (name !== undefined) checkName(name);
	let args: string[];
	// An array query matches tasks that match any of its items; each item is plain text, not search syntax.
	if (action === "list") args = [...(p.ready ? ["ready"] : ["list", ...queries(query).flatMap((q) => ["--query", q])]), ...(human ? ["--human", human] : [])];
	else if (action === "create") args = ["create", name, ...(description !== undefined ? ["--description", description] : []), ...(parent ? ["--parent", parent] : []), ...(blocked_by !== undefined ? ["--blocked-by", blocked_by] : []), "--created-by", o.creator, "--claim", o.claim, "--human", await o.user() ?? ""];
	else if (action === "edit") args = ["edit", id, ...(name !== undefined ? ["--name", name] : []), ...(description !== undefined ? ["--description", description] : []), ...(blocked_by !== undefined ? ["--blocked-by", blocked_by] : []), ...(human !== undefined ? ["--human", human] : [])];
	else if (p.status === "completed") args = ["complete", id, "--result", result || "Completed", "--claim", o.claim];
	else if (result !== undefined) throw new Error("result is only for status completed");
	else args = ["start", id, "--claim", o.claim];
	if (force && action === "status") args.push("--force");
	return args;
}
