/**
 * Core task store for dibs: run task actions against a JSONL todos file.
 * @example
 * ```ts
 * import { runFile } from "jsr:@dibs/dibs";
 * console.log(await runFile(".dibs/todos/dibs.todos.jsonl", ["list"]));
 * ```
 * @module
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { checkName, clean, parseTodo, todoLine, toTask, unknownKeys, type Task } from "./todo.ts";
import { isAlive, withLock } from "./util.ts";
import { waitFor } from "./watch.ts";
import { formatResult } from "./format.ts";

/** Thrown when a task's parent is missing, is the task itself, or is one of its descendants. */
export class ParentError extends Error {}
// A parent must exist and must not be the task itself or one of its descendants.
function checkParent(items: Task[], id: string, parent?: string) {
	const seen = new Set<string>();
	for (let p = parent; p; p = items.find((item) => item.id === p)?.parent) {
		if (p === id || seen.has(p)) throw new ParentError(`Parent cycle: ${parent} is or descends from ${id}`);
		seen.add(p);
		if (!items.some((item) => item.id === p)) throw new ParentError(`Parent task not found: ${p} (parent must be an existing task id; put details in description)`);
	}
}

/** Thrown when a blocker is missing, is the task itself, or forms a cycle. */
export class BlockerError extends Error {}
// Blockers must exist, not include the task itself, and not lead back to it through their own blockers.
function checkBlockers(items: Task[], id: string, blockers: string[] = []) {
	for (const b of blockers) {
		if (!items.some((item) => item.id === b)) throw new BlockerError(`Blocker task not found: ${b}`);
		const seen = new Set<string>(), todo = [b];
		for (let x = todo.pop(); x; x = todo.pop()) {
			if (x === id) throw new BlockerError(`Blocker cycle: ${b} is or depends on ${id}`);
			if (!seen.has(x)) { seen.add(x); todo.push(...(items.find((item) => item.id === x)?.blocked_by ?? [])); }
		}
	}
}
// The CLI process exits right after start, so its pid can't prove liveness; cli: claims last until complete or --force.
const live = (task: Task) => !!task.claimed_by && (task.claimed_by.startsWith("cli:") || isAlive(Number(task.claimed_by.split(":").pop())));
// Pi claims end in :pid; drop it so a restarted session is still the same creator.
const session = (c: string) => (c.startsWith("cli:") ? c : c.replace(/:\d+$/, ""));
export const splitIds = (s?: string): string[] | undefined => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined);
// On create a blank id is a mistake (an unset shell variable), not "no blockers": the task would look ready too early.
export const createBlockers = (s?: string): string[] | undefined => {
	if (s?.split(",").some((x) => !x.trim()) === true) throw new Error(`--blocked-by has a blank task id: "${s}" (omit the flag for no blockers)`);
	return splitIds(s);
};
// Short project-prefixed ids (like Dex/Beads) so agents copy a few characters, not a UUID.
const prefix = (file: string) => (basename(file).replace(/\.todos\.jsonl$/, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 4) || "task");
export const newId = (file: string, items: Task[]): string => { for (;;) { const id = `${prefix(file)}-${randomBytes(4).toString("hex").slice(0, 6)}`; if (!items.some((t) => t.id === id)) return id; } };
/** Resolves an exact task id, or a unique id prefix (with or without the project prefix). Throws if none or several match. */
export function findId(items: Task[], ref: string, file: string): string {
	if (!ref.trim()) throw new Error("Task id is blank"); // a blank prefix matches every task
	if (items.some((t) => t.id === ref)) return ref;
	const hits = items.filter((t) => t.id.startsWith(ref) || t.id.startsWith(`${prefix(file)}-${ref}`));
	if (hits.length === 1) return hits[0].id;
	throw new Error(hits.length ? `Ambiguous task id ${ref}: matches ${hits.map((t) => `${t.id} "${t.name}"`).join(", ")}` : `Task not found: ${ref}`);
}

/** Reads every task in the file; a missing file is an empty store. */
export function readTasks(file: string): Task[] {
	try {
		return readFileSync(file, "utf8").split("\n").flatMap((line, index) => {
			if (!line.trim()) return []; // blank lines (hand edits) are harmless
			let record: any;
			try { record = JSON.parse(line); } catch { throw new Error(`Invalid dibs JSONL record on line ${index + 1}`); }
			try { return [toTask(record, true)]; } catch (error: any) { throw new Error(`Invalid dibs JSONL record on line ${index + 1}: ${error.message}`); }
		});
	} catch (error: any) { if (error.code !== "ENOENT") throw error; return []; }
}
/** Throws if any task has a field this version does not know: rewriting the store could lose a newer dibs's data. */
export function checkWritable(items: Task[]): void {
	const [field] = items.flatMap(unknownKeys);
	if (field !== undefined) throw new Error(`unknown field ${field}: written by a newer dibs, upgrade to change this store`);
}
/** Replaces the file's tasks atomically. Callers that read first must hold the file lock. */
export function saveTasks(file: string, items: Task[]): void {
	checkWritable(items);
	const temp = `${file}.${randomUUID()}.tmp`;
	writeFileSync(temp, items.map((task) => JSON.stringify(clean(task)) + "\n").join(""), { mode: 0o600 });
	renameSync(temp, file);
}

/** Narrows list and ready: a task matches if any query is in its id, name or description, and its human matches. */
export type TaskFilter = { query?: string[]; human?: string };
const matcher = ({ query = [], human }: TaskFilter) => {
	const qs = query.map((q) => q.toLowerCase());
	return (t: Task) => (!qs.length || qs.some((q) => `${t.id}\n${t.name}\n${t.description ?? ""}`.toLowerCase().includes(q))) && (human === undefined || t.human === human);
};
/** Tasks matching the filter. */
export const listTasks = (file: string, filter: TaskFilter = {}): Task[] => readTasks(file).filter(matcher(filter));
/** Open, unclaimed tasks whose blockers are all done. */
export function readyTasks(file: string, filter: TaskFilter = {}): Task[] {
	const items = readTasks(file), match = matcher(filter);
	return items.filter((t) => match(t) && !t.completed && !live(t) && (t.blocked_by ?? []).every((b) => items.find((i) => i.id === b)?.completed ?? true));
}
/** todo.txt text for every task it can hold, the tasks it could not, the parent and blocker links it had to drop, and the unknown fields it left out. */
export function exportTodos(file: string): { text: string; skipped: string[]; dropped: string[]; unknown: string[] } {
	// Tasks todo.txt can't hold unchanged are left out and named, so the rest still export.
	const skipped: string[] = [], dropped: string[] = [];
	const items = readTasks(file).filter((task) => { try { todoLine(task); return true; } catch { skipped.push(`#${task.id} ${task.name}`); return false; } });
	const ids = new Set(items.map((task) => task.id));
	// Import rejects the whole file on a link to a task that isn't in it.
	const keep = (task: Task, kind: string, id: string) => ids.has(id) || !dropped.push(`#${task.id} ${kind} #${id}`);
	const text = items.map((task) => todoLine({ ...task, parent: task.parent && keep(task, "parent", task.parent) ? task.parent : undefined, blocked_by: task.blocked_by?.filter((b) => keep(task, "blocker", b)) }) + "\n").join("");
	const unknown = items.flatMap((task) => { const keys = unknownKeys(task); return keys.length ? [`#${task.id} ${keys.join(", ")}`] : []; });
	return { text, skipped, dropped, unknown };
}

// No mkdir here: recreating a folder that scope/migrate just moved would strand writes in an abandoned store.
const locked = <T>(file: string, fn: () => T): Promise<T> => withLock(file, fn).catch((error: any) => {
	if (error.code === "ENOENT" && !existsSync(dirname(file))) throw new Error(`${dirname(file)} no longer exists: the store was moved (scope or migrate); retry`);
	throw error;
});
/** Append the tasks `pick(existing)` returns, reading and writing under one lock. */
export function addTasks(file: string, pick: (existing: Task[]) => Task[]): Promise<number> {
	return locked(file, () => {
		const items = readTasks(file);
		const added = pick(items);
		if (added.length) saveTasks(file, [...items, ...added]);
		return added.length;
	});
}
const today = () => new Date().toISOString().slice(0, 10);

/** What a task action did; format.ts turns it into the reply text. */
export type TaskResult = { action: "created" | "started" | "completed" | "edited" | "released"; task: Task; noop: boolean; forced?: boolean; changed?: string[]; claimed?: boolean; unblocked?: Task[] };
type Who = { claim?: string; force?: boolean };

/** Adds imported todo.txt lines whose dibsid is new; returns how many were added. A bad line imports nothing. */
export function importTodos(file: string, text: string): Promise<number> {
	return locked(file, () => {
		const items = readTasks(file);
		const ids = new Set(items.map((item) => item.id));
		let added = 0, n = 0;
		for (const line of text.split(/\r?\n/)) {
			n++;
			if (!line.trim()) continue;
			let task: Task;
			// Validate every line before saving anything, so a bad file imports nothing.
			try { task = parseTodo(line); } catch (error: any) { throw new Error(`Invalid todo.txt line ${n}: ${error.message}`); }
			if (ids.has(task.id)) continue;
			ids.add(task.id); items.push(task); added++;
		}
		// Only new tasks: an old dangling parent must not block every future import.
		for (const task of items.slice(items.length - added)) { checkParent(items, task.id, task.parent); checkBlockers(items, task.id, task.blocked_by); }
		if (added) saveTasks(file, items);
		return added;
	});
}

/** Writes a whole task (sync): replaces by id or appends, and returns the stored record. `expect` holds the fields sync saw locally; any that changed since are not overwritten. */
export function putTask(file: string, input: Task, expect?: object): Promise<Task> {
	return locked(file, () => {
		const items = readTasks(file);
		checkWritable(items); // before the strict toTask below, which would call a stored field an input error
		const task: Task = { ...input }; // the caller's object stays intact for a retry
		const at = items.findIndex((item) => item.id === task.id);
		const old = items[at];
		// Fields sync saw as unchanged-locally: skip any that changed since, so a slow pull can't clobber a newer local edit.
		if (expect && old) for (const [k, v] of Object.entries(expect)) if (JSON.stringify((old as any)[k] ?? null) !== JSON.stringify(v)) delete (task as any)[k];
		// Partial merge: a stale snapshot only overwrites the fields it carries ("" clears one); todo.txt-only fields stay.
		const merged: any = { ...old, ...task };
		merged.started_at ||= null;
		merged.completed_date = merged.completed ? merged.completed_date || today() : undefined;
		checkParent(items, merged.id, merged.parent);
		const stored = toTask(clean(merged));
		items[at < 0 ? items.length : at] = stored;
		saveTasks(file, items);
		return stored;
	});
}

/** Clears a task's claim, whoever holds it; started_at stays. No claim: noop. */
export function releaseTask(file: string, ref: string): Promise<TaskResult> {
	return locked(file, () => {
		const items = readTasks(file);
		const id = findId(items, ref, file), task = items.find((item) => item.id === id)!;
		const noop = !task.claimed_by;
		if (!noop) { delete task.claimed_by; saveTasks(file, items); }
		return { action: "released", task, noop } as TaskResult;
	});
}

/** Clears every claim equal to `claim` (session end). */
export function releaseClaims(file: string, claim?: string): Promise<void> {
	return locked(file, () => {
		const items = readTasks(file);
		for (const item of items) if (item.claimed_by === claim) delete item.claimed_by;
		saveTasks(file, items);
	});
}

export type CreateInput = { name: string; description?: string; parent?: string; blockedBy?: string[]; createdBy?: string; human?: string; idempotencyKey?: string; claim?: string };
/** Creates a task; with an idempotencyKey already in the store it returns that task with noop true. */
export function createTask(file: string, input: CreateInput): Promise<TaskResult> {
	return locked(file, () => {
		const items = readTasks(file);
		const existing = input.idempotencyKey ? items.find((item) => item.idempotency_key === input.idempotencyKey) : undefined;
		if (existing) return { action: "created", task: existing, noop: true } as TaskResult;
		const parent = input.parent && findId(items, input.parent, file);
		checkParent(items, "", parent);
		const task: Task = { id: newId(file, items), name: input.name, completed: false, created: today(), started_at: null, description: input.description, parent, created_session: input.claim, created_by: input.createdBy, human: input.human, idempotency_key: input.idempotencyKey, blocked_by: input.blockedBy?.map((b) => findId(items, b, file)) };
		checkBlockers(items, task.id, task.blocked_by);
		checkName(task.name);
		items.push(clean(task));
		saveTasks(file, items);
		return { action: "created", task, noop: false } as TaskResult;
	});
}

// Resolves ref and applies the checks every task action shares: force permission, live claims, open blockers.
function target(items: Task[], file: string, ref: string, action: string, { claim, force: wantForce }: Who) {
	const id = findId(items, ref, file);
	const index = items.findIndex((item) => item?.id === id);
	const found = items[index];
	if (!found) throw new Error(`Task not found: ${ref}`);
	if (action === "start" && found.completed) throw new Error(`Task ${ref} is already completed; create a new task for follow-up work`);
	const owner = found.claimed_by;
	// shortcut: a reused pid keeps a claim looking live until --force or release; upgrade by storing a process start time.
	// Forcing is the delegator's call: only the creating session may (tasks with no recorded creator: anyone).
	const force = !!wantForce && (!found.created_session || session(found.created_session) === session(claim ?? ""));
	// Refuse a force the caller may not use even when nothing needs forcing, so the agent learns not to reach for it.
	if (wantForce && !force) throw new Error(`Task ${ref}: --force refused; only its creator (${found.created_session}) may force it. Retry without force, and if the task is blocked or claimed, report that and stop.`);
	const claimed = (action === "start" || action === "complete") && !!owner && owner !== claim && live(found);
	if (claimed && !force) throw new Error(`Task ${ref} is claimed by ${owner}`);
	const open = action === "start" || (action === "complete" && !found.completed) ? (found.blocked_by ?? []).filter((b) => items.find((i) => i.id === b)?.completed === false) : [];
	if (open.length && !force) throw new Error(`Task ${ref} is blocked by open task(s) ${open.join(", ")}; wait for them (todo_wait / dibs wait ${open.join(" ")}), then ${action} again`);
	return { index, task: found, force, forced: force && (claimed || open.length > 0) };
}

/** Starts a task and claims it for `claim`. Already started without force: noop (a new claim is still recorded). */
export function startTask(file: string, ref: string, who: Who = {}): Promise<TaskResult> {
	return locked(file, () => {
		const items = readTasks(file);
		const { index, task, forced } = target(items, file, ref, "start", who);
		const claimed = !!who.claim;
		let noop = false;
		if (task.started_at && !forced) {
			noop = true;
			if (!who.claim || task.claimed_by === who.claim) return { action: "started", task, noop, claimed } as TaskResult;
			task.claimed_by = who.claim;
		} else {
			task.started_at = new Date().toISOString();
			if (who.claim) task.claimed_by = who.claim;
		}
		items[index] = clean(task);
		saveTasks(file, items);
		return { action: "started", task, noop, forced, claimed } as TaskResult;
	});
}

// Open and waiting on an open blocker or an open subtask.
const blocked = (items: Task[], t: Task) => !t.completed && ((t.blocked_by ?? []).some((b) => items.find((i) => i.id === b)?.completed === false) || items.some((c) => c.parent === t.id && !c.completed));
// Open tasks that `id` was the last open blocker of: explicit blocked_by, or a parent whose last open subtask was `id`.
function unblockedBy(items: Task[], id: string): Task[] {
	const parent = items.find((c) => c.id === id)?.parent;
	return items.filter((t) => !t.completed && (t.blocked_by?.includes(id) || t.id === parent) && !blocked(items, t));
}

/** Completes a task and drops its claim. Already completed without force: noop. */
export function completeTask(file: string, ref: string, opts: Who & { result?: string; completedBy?: string } = {}): Promise<TaskResult> {
	return locked(file, () => {
		const items = readTasks(file);
		const { index, task, force } = target(items, file, ref, "complete", opts);
		if (task.completed && !force) return { action: "completed", task, noop: true } as TaskResult;
		task.claimed_by = undefined; task.completed = true; task.completed_date ||= today(); task.result = opts.result; task.completed_by = opts.completedBy;
		items[index] = clean(task);
		saveTasks(file, items);
		return { action: "completed", task, noop: false, unblocked: unblockedBy(items, task.id) } as TaskResult;
	});
}

/** Edits the fields given; `changed` lists those whose value differs afterwards. */
export function editTask(file: string, ref: string, opts: Who & { name?: string; description?: string; human?: string; blockedBy?: string[] } = {}): Promise<TaskResult> {
	return locked(file, () => {
		const items = readTasks(file);
		const { index, task } = target(items, file, ref, "edit", opts);
		const snap = () => [task.name, task.description ?? "", task.blocked_by ?? [], task.human ?? ""].map((v) => JSON.stringify(v));
		const before = snap();
		if (opts.name !== undefined) task.name = opts.name;
		if (opts.description !== undefined) task.description = opts.description;
		if (opts.human !== undefined) task.human = opts.human;
		if (opts.blockedBy !== undefined) { task.blocked_by = opts.blockedBy.map((b) => findId(items, b, file)); checkBlockers(items, task.id, task.blocked_by); }
		if (opts.name !== undefined) checkName(task.name);
		items[index] = clean(task);
		saveTasks(file, items);
		const after = snap();
		const changed = ["name", "description", "blocked_by", "human"].filter((_, i) => after[i] !== before[i]);
		return { action: "edited", task, noop: !changed.length, changed } as TaskResult;
	});
}

/** Runs an action (list, ready, export, import, put, create, start, complete, edit, release) against a dibs JSONL todos file and returns its output. */
export function runFile(file: string, args: string[]): string | Promise<string> {
	const [action, value] = args;
	if (action === "list" || action === "ready") {
		// Repeated --query flags: a task matches if any of them does.
		const query = args.flatMap((a, i) => a === "--query" && args[i + 1] !== undefined ? [args[i + 1]] : []);
		const filter = { query, human: args.includes("--human") ? args[args.indexOf("--human") + 1] : undefined };
		return JSON.stringify((action === "list" ? listTasks : readyTasks)(file, filter));
	}
	if (action === "export") return JSON.stringify(exportTodos(file));
	return (async () => {
		if (action === "import") return `Imported ${await importTodos(file, value)} tasks`;
		if (action === "put") return `put: ${(await putTask(file, JSON.parse(value), args[2] ? JSON.parse(args[2]) : undefined)).id}`;
		// Walk option/value pairs by position so values that look like flags stay values.
		const o: Record<string, string> = {};
		for (let i = action === "release" ? 1 : 2; i < args.length; i++) {
			if (args[i] === "--force" || args[i] === "--json") { o[args[i]] = "1"; continue; }
			o[args[i]] = args[++i];
		}
		const who = { claim: o["--claim"], force: !!o["--force"] };
		if (action === "release") { await releaseClaims(file, o["--claim"]); return "release"; }
		const result = action === "create" ? await createTask(file, { name: value, description: o["--description"], parent: o["--parent"], blockedBy: createBlockers("--blocked-by" in o ? o["--blocked-by"] ?? "" : undefined), createdBy: o["--created-by"], human: o["--human"], idempotencyKey: o["--idempotency-key"], claim: o["--claim"] })
			: action === "start" ? await startTask(file, value, who)
			: action === "complete" ? await completeTask(file, value, { ...who, result: o["--result"], completedBy: o["--completed-by"] })
			: action === "edit" ? await editTask(file, value, { ...who, name: o["--name"], description: o["--description"], human: o["--human"], blockedBy: o["--blocked-by"] === undefined ? undefined : splitIds(o["--blocked-by"]) ?? [] })
			: undefined;
		if (!result) { findId(readTasks(file), value, file); throw new Error(`Unknown action: ${action}`) }
		return formatResult(result, !!o["--json"]);
	})();
}


/** Blocks until every task (id or unique prefix) is completed, or timeoutMs/signal ends the wait. Returns the completed tasks, the full ids still open, and elapsed_seconds. */
export async function waitTasks(file: string, ids: string[], opts: { timeoutMs: number; signal?: AbortSignal }): Promise<{ done: Task[]; open: string[]; elapsed_seconds: number }> {
	if (!ids.length) throw new Error("wait needs at least one task id");
	const started = Date.now();
	const withElapsed = <T extends { done: Task[]; open: string[] }>(r: T) => ({ ...r, elapsed_seconds: Math.round((Date.now() - started) / 1000) });
	const read = async (): Promise<Task[]> => listTasks(file);
	const all = await read(), full = ids.map((r) => findId(all, r, file));
	const split = (items: Task[]) => ({ done: full.flatMap((id) => items.filter((t) => t.id === id && t.completed)), open: full.filter((id) => !items.some((t) => t.id === id && t.completed)) });
	const r = (await waitFor(file, async () => { const next = split(await read()); return next.open.length ? undefined : next; }, opts)) ?? split(await read());
	return withElapsed(r);
}
