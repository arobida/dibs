import { createHash } from "node:crypto";

// One JSONL record per task. todo.txt fields get their own keys; +projects, @contexts and other key:value tags stay in name (todo.txt description).
export interface Task {
	id: string;
	name: string;
	completed: boolean;
	priority?: string; // A-Z
	created?: string; // YYYY-MM-DD
	completed_date?: string; // YYYY-MM-DD
	started_at: string | null;
	description?: string;
	parent?: string;
	result?: string;
	claimed_by?: string; // "<sessionId>:<pid>"; local only, never synced
	created_session?: string; // claim of the session that created it; only it may force past blockers
	created_by?: string; // agent name (pi, claude-code, cli, ...) or "@user" when a human created it
	completed_by?: string; // agent name that completed it, same form as created_by
	human?: string; // GitHub username (no @) of the human in the loop
	idempotency_key?: string; // create retry key; local only, never synced or exported
	blocked_by?: string[]; // ids of tasks that must complete first; local only
}

const date = /^\d{4}-\d{2}-\d{2}$/;
const optional = ["priority", "created", "completed_date", "description", "parent", "result", "claimed_by", "created_session", "created_by", "completed_by", "human", "idempotency_key"] as const;

// Validates a parsed JSONL record and returns it as a Task; unknown keys are rejected so typos never pass silently,
// except when reading the store (`keepUnknown`), which may hold a newer dibs's fields.
export function toTask(record: any, keepUnknown = false): Task {
	if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error("not an object");
	const [extra] = keepUnknown ? [] : unknownKeys(record);
	if (extra !== undefined) throw new Error(`unknown key ${extra}`);
	if (typeof record.id !== "string" || !record.id) throw new Error("bad id");
	if (typeof record.name !== "string" || !record.name.trim() || /[\r\n]/.test(record.name)) throw new Error("bad name");
	if (typeof record.completed !== "boolean") throw new Error("bad completed");
	if (record.started_at !== null && typeof record.started_at !== "string") throw new Error("bad started_at");
	for (const key of optional) if (record[key] !== undefined && typeof record[key] !== "string") throw new Error(`bad ${key}`);
	if (record.blocked_by !== undefined && (!Array.isArray(record.blocked_by) || record.blocked_by.some((id: any) => typeof id !== "string"))) throw new Error("bad blocked_by");
	if (record.priority !== undefined && !/^[A-Z]$/.test(record.priority)) throw new Error("bad priority");
	for (const key of ["created", "completed_date"] as const) if (record[key] !== undefined && !date.test(record[key])) throw new Error(`bad ${key}`);
	return record;
}

// Drops empty optional fields and writes keys in schema order, so records stay minimal and stable.
const order = ["id", "name", "completed", "priority", "created", "completed_date", "started_at", "description", "parent", "result", "claimed_by", "created_session", "created_by", "completed_by", "human", "idempotency_key", "blocked_by"];
export const unknownKeys = (record: object): string[] => Object.keys(record).filter((key) => !order.includes(key));
// Unknown keys keep even empty values, so saveTasks still sees them and refuses to drop them.
export const clean = (task: Task): Task => Object.fromEntries(Object.entries(task).sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)).filter(([key, value]) => !order.includes(key) || value !== undefined && (value !== "" || key === "name") && !(Array.isArray(value) && !value.length))) as Task;

export function parseTodo(line: string): Task {
	const meta: Record<string, string> = {};
	let body = line.replace(/(?:^|\s)(dibsid|dibsstart|dibsdesc|dibsparent|dibsresult|dibsby|dibsdone|dibshuman|dibsblocked|pri):([^\s:]+)/g, (match, key, value) => {
		if (key === "pri" && !/^[A-Z]$/.test(value)) return match;
		try { meta[key] = decodeURIComponent(value); return ""; } catch { return match; }
	}).trim();
	const done = body.match(/^x\s+(?:(\d{4}-\d{2}-\d{2})\s+)?/);
	if (done) body = body.slice(done[0].length);
	const pri = done ? undefined : body.match(/^\(([A-Z])\)\s+/);
	if (pri) body = body.slice(pri[0].length);
	const created = body.match(/^(\d{4}-\d{2}-\d{2})\s+/);
	if (created) body = body.slice(created[0].length);
	return toTask(clean({
		id: meta.dibsid || `line-${createHash("sha256").update(line).digest("hex").slice(0, 12)}`,
		name: body, completed: !!done, priority: pri?.[1] ?? meta.pri, created: created?.[1], completed_date: done?.[1],
		started_at: meta.dibsstart || null, description: meta.dibsdesc, parent: meta.dibsparent, result: meta.dibsresult, created_by: meta.dibsby, completed_by: meta.dibsdone, human: meta.dibshuman, blocked_by: meta.dibsblocked?.split(",").filter(Boolean),
	}));
}

// Renders a task as a todo.txt line (export). Completed tasks move priority to pri: per the todo.txt spec.
export function todoLine(task: Task): string {
	const head = task.completed ? ["x", task.completed_date] : [task.priority && `(${task.priority})`];
	const tags = Object.entries({ pri: task.completed ? task.priority : undefined, dibsid: task.id, dibsstart: task.started_at, dibsdesc: task.description, dibsparent: task.parent, dibsresult: task.result, dibsby: task.created_by, dibsdone: task.completed_by, dibshuman: task.human, dibsblocked: task.blocked_by?.join(",") })
		.filter(([, value]) => typeof value === "string" && value !== "").map(([key, value]) => `${key}:${encodeURIComponent(value as string)}`);
	const line = [...head, task.created, task.name.trim(), ...tags].filter(Boolean).join(" ");
	// todo.txt has no escape, so a name that reads back as a marker (x, (A), date) must be refused rather than exported wrong.
	const back = parseTodo(line);
	if (back.name !== task.name.trim() || back.completed !== task.completed) throw new Error(`Task ${task.id} name cannot be exported to todo.txt without changing it: ${task.name}`);
	return line;
}

// Names must survive a todo.txt export/import round trip.
export function checkName(name: string) {
	if (/[\r\n]/.test(name) || !name.trim()) throw new Error("Task name must be a non-empty single line");
	if (/^\s*x\s/.test(name)) throw new Error('Task name must not start with "x " (todo.txt completion marker)');
	if (/^\s*-/.test(name)) throw new Error('Task name must not start with "-"');
	if (/(?:^|\s)dibs(?:id|start|desc|parent|result|by|done|human|blocked):/.test(name)) throw new Error("Task name must not contain dibs metadata tokens (dibsid:, dibsstart:, dibsdesc:, dibsparent:, dibsresult:, dibsby:, dibsdone:, dibshuman:, dibsblocked:)");
}
