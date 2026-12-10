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
import { checkName, clean, parseTodo, todoLine, toTask, type Task } from "./todo.ts";
import { isAlive, withLock } from "./util.ts";
import { waitFor } from "./watch.ts";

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
const ids = (s?: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined);
// Short project-prefixed ids (like Dex/Beads) so agents copy a few characters, not a UUID.
const prefix = (file: string) => (basename(file).replace(/\.todos\.jsonl$/, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 4) || "task");
export const newId = (file: string, items: Task[]): string => { for (;;) { const id = `${prefix(file)}-${randomBytes(4).toString("hex").slice(0, 6)}`; if (!items.some((t) => t.id === id)) return id; } };
/** Resolves an exact task id, or a unique id prefix (with or without the project prefix). Throws if none or several match. */
export function findId(items: Task[], ref: string, file: string): string {
	if (items.some((t) => t.id === ref)) return ref;
	const hits = items.filter((t) => t.id.startsWith(ref) || t.id.startsWith(`${prefix(file)}-${ref}`));
	if (hits.length === 1) return hits[0].id;
	throw new Error(hits.length ? `Ambiguous task id ${ref}: matches ${hits.map((t) => `${t.id} "${t.name}"`).join(", ")}` : `Task not found: ${ref}`);
}

/** Runs an action (list, ready, export, import, put, create, start, complete, edit, release) against a dibs JSONL todos file and returns its output. */
export function runFile(file: string, args: string[]): string | Promise<string> {
	const [action, value] = args;
	if (action === "list" || action === "ready" || action === "export") return mutate();
	// No mkdir here: recreating a folder that scope/migrate just moved would strand writes in an abandoned store.
	return withLock(file, mutate).catch((error: any) => {
		if (error.code === "ENOENT" && !existsSync(dirname(file))) throw new Error(`${dirname(file)} no longer exists: the store was moved (scope or migrate); retry`);
		throw error;
	});
	function mutate(): string {
	let items: Task[] = [];
	try {
		const data = readFileSync(file, "utf8");
		items = data.split("\n").flatMap((line, index) => {
			if (!line.trim()) return []; // blank lines (hand edits) are harmless
			let record: any;
			try { record = JSON.parse(line); } catch { throw new Error(`Invalid dibs JSONL record on line ${index + 1}`); }
			try { return [toTask(record)]; } catch (error: any) { throw new Error(`Invalid dibs JSONL record on line ${index + 1}: ${error.message}`); }
		});
	} catch (error: any) { if (error.code !== "ENOENT") throw error; }
	if (action === "export") {
		// Tasks todo.txt can't hold unchanged are left out and named, so the rest still export.
		const skipped: string[] = [];
		const text = items.flatMap((task) => { try { return [todoLine(task) + "\n"]; } catch { skipped.push(`#${task.id} ${task.name}`); return []; } }).join("");
		return JSON.stringify({ text, skipped });
	}
	// Repeated --query flags: a task matches if any of them does.
	const qs = args.flatMap((a, i) => a === "--query" && args[i + 1] !== undefined ? [args[i + 1].toLowerCase()] : []);
	const h = args.includes("--human") ? args[args.indexOf("--human") + 1] : undefined;
	const match = (t: Task) => (!qs.length || qs.some((q) => `${t.id}\n${t.name}\n${t.description ?? ""}`.toLowerCase().includes(q))) && (h === undefined || t.human === h);
	if (action === "list") return JSON.stringify(items.filter(match));
	if (action === "ready") return JSON.stringify(items.filter((t) => match(t) && !t.completed && !live(t) && (t.blocked_by ?? []).every((b) => items.find((i) => i.id === b)?.completed ?? true)));
	const save = () => { const temp = `${file}.${randomUUID()}.tmp`; writeFileSync(temp, items.map((task) => JSON.stringify(clean(task)) + "\n").join(""), { mode: 0o600 }); renameSync(temp, file); };
	const today = () => new Date().toISOString().slice(0, 10);
	if (action === "import") {
		// Each todo.txt line becomes one record; lines whose dibsid already exists are skipped.
		const ids = new Set(items.map((item) => item.id));
		let added = 0, n = 0;
		for (const line of value.split(/\r?\n/)) {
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
		if (added) save();
		return `Imported ${added} tasks`;
	}
	if (action === "put") {
		// Sync writes a whole task (JSON in value): replace by id, or append.
		const task: Task = JSON.parse(value);
		const at = items.findIndex((item) => item.id === task.id);
		const old = items[at];
		// Fields sync saw as unchanged-locally: skip any that changed since, so a slow pull can't clobber a newer local edit.
		if (args[2] && old) for (const [k, v] of Object.entries(JSON.parse(args[2]))) if (JSON.stringify((old as any)[k] ?? null) !== JSON.stringify(v)) delete (task as any)[k];
		// Partial merge: a stale snapshot only overwrites the fields it carries ("" clears one); todo.txt-only fields stay.
		const merged: any = { ...old, ...task };
		merged.started_at ||= null;
		merged.completed_date = merged.completed ? merged.completed_date || today() : undefined;
		checkParent(items, merged.id, merged.parent);
		items[at < 0 ? items.length : at] = toTask(clean(merged));
		save();
		return `put: ${task.id}`;
	}
	// Walk option/value pairs by position so values that look like flags stay values.
	const options: Record<string, string> = {};
	for (let i = action === "release" ? 1 : 2; i < args.length; i++) {
		if (args[i] === "--force" || args[i] === "--json") { options[args[i]] = "1"; continue; }
		options[args[i]] = args[++i];
	}
	const option = (key: string): string | undefined => options[key];
	const asJson = !!option("--json");
	const reply = (prose: string, data: Record<string, unknown>) => asJson ? JSON.stringify(data) : prose;
	if (action === "release") {
		// Clears every claim equal to --claim (session end).
		for (const item of items) if (item.claimed_by === option("--claim")) delete item.claimed_by;
		save();
		return "release";
	}
	let task: Task;
	let index = items.length;
	let forced = false;
	let noop = false;
	if (action === "create") {
		const key = option("--idempotency-key");
		if (key) {
			const existing = items.find((item) => item.idempotency_key === key);
			if (existing) {
				task = existing;
				const what = `task ${task.id} "${task.name}"`;
				const desc = task.description ? `; description: "${task.description}"` : "; no description";
				const blockers = task.blocked_by?.length ? `; blocked by ${task.blocked_by.join(", ")}` : "";
				return reply(`Already created ${what}${desc}${task.parent ? `; parent ${task.parent}` : ""}${blockers}`, { action: "created", id: task.id, name: task.name, description: task.description ?? null, parent: task.parent ?? null, blocked_by: task.blocked_by ?? [], idempotency_key: key, noop: true });
			}
		}
		const parent = option("--parent") && findId(items, option("--parent")!, file);
		checkParent(items, "", parent);
		task = { id: newId(file, items), name: value, completed: false, created: today(), started_at: null, description: option("--description"), parent, created_session: option("--claim"), created_by: option("--created-by"), human: option("--human"), idempotency_key: key, blocked_by: ids(option("--blocked-by"))?.map((b) => findId(items, b, file)) };
		checkBlockers(items, task.id, task.blocked_by);
	} else {
		const ref = findId(items, value, file);
		index = items.findIndex((item) => item?.id === ref);
		const found = items[index];
		if (!found) throw new Error(`Task not found: ${value}`);
		task = found;
		var before = JSON.stringify([found.name, found.description ?? "", found.blocked_by ?? [], found.human ?? ""]);
		const claim = option("--claim"), owner = found.claimed_by;
		// shortcut: a reused pid keeps a claim looking live until --force or release; upgrade by storing a process start time.
		// Forcing is the delegator's call: only the creating session may (tasks with no recorded creator: anyone).
		const force = !!option("--force") && (!found.created_session || session(found.created_session) === session(claim ?? ""));
		// Refuse a force the caller may not use even when nothing needs forcing, so the agent learns not to reach for it.
		if (option("--force") && !force) throw new Error(`Task ${value}: --force refused; only its creator (${found.created_session}) may force it. Retry without force, and if the task is blocked or claimed, report that and stop.`);
		const claimed = (action === "start" || action === "complete") && !!owner && owner !== claim && live(found);
		if (claimed && !force) throw new Error(`Task ${value} is claimed by ${owner}`);
		const open = action === "start" || (action === "complete" && !found.completed) ? (found.blocked_by ?? []).filter((b) => items.find((i) => i.id === b)?.completed === false) : [];
		if (open.length && !force) throw new Error(`Task ${value} is blocked by open task(s) ${open.join(", ")}; wait for them (todo_wait / dibs wait ${open.join(" ")}), then ${action} again`);
		forced = force && (claimed || open.length > 0);
		if (action === "start") {
			if (found.started_at && !forced) {
				noop = true;
				if (claim && found.claimed_by !== claim) task.claimed_by = claim;
				else {
					const what = `task ${task.id} "${task.name}"`;
					return reply(`Already started ${what}${claim ? "; claimed by this session" : ""}`, { action: "started", id: task.id, name: task.name, status: "started", noop: true, claimed_by: task.claimed_by ?? null });
				}
			} else {
				task.started_at = new Date().toISOString();
				if (claim) task.claimed_by = claim;
			}
		}
		else if (action === "complete") {
			if (found.completed && !force) {
				const what = `task ${task.id} "${task.name}"`;
				return reply(`Already completed ${what}; result unchanged`, { action: "completed", id: task.id, name: task.name, result: task.result ?? null, noop: true });
			}
			task.claimed_by = undefined; task.completed = true; task.completed_date ||= today(); task.result = option("--result"); task.completed_by = option("--completed-by");
			if (found.completed && force) noop = false; // intentional result update
		}
		else if (action === "edit") { if (option("--name") !== undefined) task.name = option("--name")!; if (option("--description") !== undefined) task.description = option("--description"); if (option("--human") !== undefined) task.human = option("--human"); if (option("--blocked-by") !== undefined) { task.blocked_by = ids(option("--blocked-by"))?.map((b) => findId(items, b, file)); checkBlockers(items, task.id, task.blocked_by); } }
		else throw new Error(`Unknown action: ${action}`);
	}
	if (action === "create" || (action === "edit" && option("--name") !== undefined)) checkName(task.name);
	items[index] = clean(task);
	save();
	// Echo the fields a model may have meant to set, so an omission shows up in the reply.
	const what = `task ${task.id} "${task.name}"`, blockers = task.blocked_by?.length ? `; blocked by ${task.blocked_by.join(", ")}` : "";
	const desc = task.description ? `; description: "${task.description}"` : "; no description";
	if (action === "create") return reply(`Created ${what}${desc}${task.parent ? `; parent ${task.parent}` : ""}${blockers}`, { action: "created", id: task.id, name: task.name, description: task.description ?? null, parent: task.parent ?? null, blocked_by: task.blocked_by ?? [], ...(task.idempotency_key ? { idempotency_key: task.idempotency_key } : {}) });
	if (action === "start") return reply(`${noop ? "Already started" : "Started"} ${what}${option("--claim") ? "; claimed by this session" : ""}${forced ? " (forced)" : ""}`, { action: "started", id: task.id, name: task.name, status: "started", noop, claimed_by: task.claimed_by ?? null, ...(forced ? { forced: true } : {}) });
	if (action === "complete") return reply(`Completed ${what}; ${task.result ? `result: ${task.result}` : "no result"}`, { action: "completed", id: task.id, name: task.name, result: task.result ?? null });
	const after = [task.name, task.description ?? "", task.blocked_by ?? [], task.human ?? ""], was = JSON.parse(before!);
	const changed = ["name", "description", "blocked_by", "human"].filter((_, i) => JSON.stringify(after[i]) !== JSON.stringify(was[i]));
	return reply(`${changed.length ? `Updated ${what}; changed ${changed.join(", ")}` : `No change to ${what}; values already set`}${desc}${blockers}`, { action: "edited", id: task.id, name: task.name, changed, description: task.description ?? null, blocked_by: task.blocked_by ?? [], human: task.human ?? null, noop: !changed.length });
	}
}

/** Blocks until every task (id or unique prefix) is completed, or timeoutMs/signal ends the wait. Returns the completed tasks, the full ids still open, and elapsed_seconds. */
export async function waitTasks(file: string, ids: string[], opts: { timeoutMs: number; signal?: AbortSignal }): Promise<{ done: Task[]; open: string[]; elapsed_seconds: number }> {
	if (!ids.length) throw new Error("wait needs at least one task id");
	const started = Date.now();
	const withElapsed = <T extends { done: Task[]; open: string[] }>(r: T) => ({ ...r, elapsed_seconds: Math.round((Date.now() - started) / 1000) });
	const read = async (): Promise<Task[]> => JSON.parse(await runFile(file, ["list"]));
	const all = await read(), full = ids.map((r) => findId(all, r, file));
	const split = (items: Task[]) => ({ done: full.flatMap((id) => items.filter((t) => t.id === id && t.completed)), open: full.filter((id) => !items.some((t) => t.id === id && t.completed)) });
	const r = (await waitFor(file, async () => { const next = split(await read()); return next.open.length ? undefined : next; }, opts)) ?? split(await read());
	return withElapsed(r);
}
