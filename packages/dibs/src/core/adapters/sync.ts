import { join } from "node:path";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { type Task, toTask } from "../todo.ts";
import { randomUUID } from "node:crypto";
import { readJsonl, withLock } from "../util.ts";
import { ParentError, checkWritable, listTasks, putTask, readTasks } from "../tasks.ts";

// An external todo app. Tasks use dibs's shape; ids are the app's own.
export interface Adapter {
	name: string;
	// Fields the app can hold; others are neither pushed nor pulled. Default: all.
	fields?: readonly (typeof fields)[number][];
	list(): Promise<Task[]>;
	// Must return the item an earlier create left for the same task id: a sync killed before it saved the link creates again.
	create(task: Task): Promise<string>;
	// Called once the link is saved, so create's trace of the task id can go.
	linked?(id: string, task: Task): Promise<void>;
	// Returns the fields it could not apply; sync keeps those as pending local changes.
	update(id: string, patch: Partial<Task>): Promise<string[] | void>;
}

// Each link remembers both ids and the task as of the last sync, so a 3-way compare tells which side changed.
// `pending` marks a pull whose local task may not be saved yet.
interface Link { local: string; remote: string; base: Task; pending?: true }
const toLink = (r: Record<string, unknown>): Link => {
	if (typeof r.local !== "string" || typeof r.remote !== "string") throw new Error("bad link ids");
	return { local: r.local, remote: r.remote, base: toTask(r.base), ...(r.pending === true && { pending: true as const }) };
};
const fields = ["name", "description", "completed", "started_at", "result", "parent"] as const;

// Two-way sync of the dibs todos file with one adapter. Per field: only one side changed -> copy it; both -> dibs wins.
// Only tasks whose human matches `human` take part; agent tasks (no human) and others are left untouched.
// Deletions are never propagated: a task missing on one side just stays unlinked.
export async function sync(file: string, base: string, adapter: Adapter, human: string): Promise<"skipped" | void> {
	const linksFile = join(base, "sync", `${adapter.name}.jsonl`);
	// A move that finished first took the store: syncing the empty path would duplicate every task.
	const checkStore = () => { if (!existsSync(file)) throw new Error(`${file} no longer exists: the store was moved (scope or migrate) or deleted; retry`); };
	checkStore(); // before mkdir: a stray folder at the old path would block migrating back
	mkdirSync(join(base, "sync"), { recursive: true });
	return withLock(linksFile, async () => {
	checkStore();
	const stored = readTasks(file), storedIds = new Set(stored.map((t) => t.id));
	checkWritable(stored); // before the remote or links change: a half-done sync would duplicate tasks
	// A killed pull either saved its task, so the link holds, or did not, so the pull starts over.
	const links = readJsonl(linksFile, toLink).filter((l) => !l.pending || storedIds.has(l.local));
	for (const l of links) delete l.pending;
	const saveLinks = () => {
		const temp = `${linksFile}.${randomUUID()}.tmp`;
		writeFileSync(temp, links.map((l) => JSON.stringify(l)).join("\n") + "\n");
		renameSync(temp, linksFile);
	};
	// Each new link is saved at once, since a kill skips `finally`; `finally` saves the updated bases, even if a later step throws.
	try {
	const mine: Task[] = listTasks(file).filter((t: Task) => t.human === human), ids = new Set(mine.map((t) => t.id));
	// A parent outside the synced set can't exist remotely; hiding it stops the next pull from clearing it locally.
	const local = mine.map((t) => t.parent && !ids.has(t.parent) ? { ...t, parent: undefined } : t);
	const remote = await adapter.list();
	const byLocal = new Map(local.map((t) => [t.id, t])), byRemote = new Map(remote.map((t) => [t.id, t]));
	const toRemote = new Map(links.map((l) => [l.local, l.remote])), toLocal = new Map(links.map((l) => [l.remote, l.local]));
	const norm = (t: Task): Task => ({ id: t.id, name: t.name, completed: t.completed, started_at: t.started_at ?? null, description: t.description || undefined, parent: t.parent || undefined, result: t.result || undefined });
	// A rejected parent is cleared ("" overrides the stored value) so one bad link doesn't abort the sync. Returns the saved record.
	const put = async (t: Task, expect?: object): Promise<Task> => {
		try { return norm(await putTask(file, t, expect)); } catch (e) { if (!(e instanceof ParentError)) throw e; return norm(await putTask(file, { ...t, parent: "" }, expect)); }
	};
	// Parents first, so a child's parent is already linked when it is created.
	const depth = (t: Task, m: Map<string, Task>, n = 0): number => t.parent && m.has(t.parent) && n < 50 ? depth(m.get(t.parent)!, m, n + 1) + 1 : 0;
	for (const t of [...local].sort((a, b) => depth(a, byLocal) - depth(b, byLocal))) {
		if (toRemote.has(t.id)) continue;
		// Only synced fields go out, so local-only ones (claimed_by) never reach the adapter.
		const out = { id: t.id, ...Object.fromEntries((adapter.fields ?? fields).map((f) => [f, t[f]])), parent: t.parent && toRemote.get(t.parent) } as Task;
		const id = await adapter.create(out);
		toRemote.set(t.id, id); toLocal.set(id, t.id);
		// Already listed: a killed sync created it. Its values are the base, so local edits made since are pushed, not reverted.
		const r = byRemote.get(id), rv = r && norm({ ...r, parent: r.parent && toLocal.get(r.parent) });
		links.push({ local: t.id, remote: id, base: { ...norm(t), ...(rv && Object.fromEntries((adapter.fields ?? fields).map((f) => [f, rv[f]]))) } });
		saveLinks();
		await adapter.linked?.(id, out);
	}
	for (const r of [...remote].sort((a, b) => depth(a, byRemote) - depth(b, byRemote))) {
		if (toLocal.has(r.id)) continue;
		const t = norm({ ...r, id: randomUUID(), parent: r.parent && toLocal.get(r.parent) });
		const link: Link = { local: t.id, remote: r.id, base: t, pending: true };
		links.push(link);
		saveLinks();
		link.base = await put({ ...t, human }); // pulled tasks join the synced set
		delete link.pending;
		toRemote.set(t.id, r.id); toLocal.set(r.id, t.id);
	}
	for (const link of links) {
		const l = byLocal.get(link.local), r = byRemote.get(link.remote);
		if (!l || !r) continue;
		const lv = norm(l), rv = norm({ ...r, id: l.id, parent: r.parent && toLocal.get(r.parent) }), b = link.base;
		const push: Partial<Task> = {}, pull: Partial<Task> = {};
		for (const f of adapter.fields ?? fields) {
			// Skip values the remote already has, so adapters needn't re-read to avoid no-op writes.
			if (lv[f] !== b[f]) { if (lv[f] !== rv[f]) (push as Record<string, unknown>)[f] = lv[f]; }
			else if (rv[f] !== b[f]) (pull as Record<string, unknown>)[f] = rv[f];
		}
		const skipped = Object.keys(push).length ? (await adapter.update(r.id, { ...push, parent: push.parent && toRemote.get(push.parent), result: lv.result })) ?? [] : [];
		// New base from agreed/accepted fields only: the saved record may carry local edits made mid-sync, which must stay pending.
		const nb: Record<string, unknown> = { ...b };
		for (const f of adapter.fields ?? fields) if (lv[f] === rv[f]) nb[f] = lv[f];
		for (const [f, v] of Object.entries(push)) if (!skipped.includes(f)) nb[f] = v;
		if (Object.keys(pull).length) {
			const saved = await put({ id: lv.id, ...Object.fromEntries(Object.entries(pull).map(([k, v]) => [k, v ?? ""])) } as Task, Object.fromEntries(Object.keys(pull).map((k) => [k, (lv as any)[k] ?? null])));
			for (const [k, v] of Object.entries(pull)) if ((saved as any)[k] === v) nb[k] = v; // refused pull keeps the old base
		}
		link.base = nb as unknown as Task;
	}
	} finally { saveLinks(); }
	}, 0).catch((e: any) => {
		// Another process is already syncing this adapter; its run covers our changes.
		if (e.code === "ELOCKED" && e.lock === `${linksFile}.lock`) return "skipped";
		throw e;
	});
}
