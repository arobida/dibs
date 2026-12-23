import type { Ctx } from "../../ctx.ts";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Adapter } from "../sync.ts";
import { dibsHome } from "../../store.ts";

// The auth token is a secret: kept in ~/.dibs/adapters/things.json (0600), never in a config.json that may be committed.
const tokenFile = () => join(dibsHome(), "adapters", "things.json");
export const validToken = (v: unknown): v is string => typeof v === "string" && /^[\w-]+$/.test(v);
export function saveThingsToken(token: string): string {
	if (!validToken(token)) throw new Error("Invalid Things auth token");
	mkdirSync(join(dibsHome(), "adapters"), { recursive: true, mode: 0o700 });
	const file = tokenFile(), temp = `${file}.${randomUUID()}.tmp`;
	try {
		writeFileSync(temp, JSON.stringify({ token }) + "\n", { flag: "wx", mode: 0o600 });
		renameSync(temp, file);
	} finally { rmSync(temp, { force: true }); }
	return `Saved Things auth token to ${file}`;
}
export function readThingsToken(): unknown {
	if (process.env.DIBS_THINGS_TOKEN) return process.env.DIBS_THINGS_TOKEN;
	try { return JSON.parse(readFileSync(tokenFile(), "utf8")).token; }
	catch { return undefined; }
}
function token(): string {
	const value = readThingsToken();
	if (!validToken(value)) throw new Error("Things auth token missing or invalid: run dibs init --connect");
	return value;
}

// Marks a new to-do's notes so the next read can find its Things id (the URL scheme cannot return it to a CLI).
// New to-dos carry their encoded dibs task id at the end of the notes until sync has saved the link.
const marker = /\n*\[dibs:([\w.~!'()*%-]+)\]\s*$/;
// The URL scheme writes but cannot read, so reads go through Things' AppleScript dictionary (JXA).
// Each dibs project syncs with the Things project of the same name; the name is passed as argv, never spliced into code.
const LIST = `function run([name]) { const p = Application("Things3").projects.whose({ name })(); return p.length ? JSON.stringify(p[0].toDos().map(t => ({ id: t.id(), name: t.name(), notes: t.notes(), status: t.status() }))) : "null"; }`;

export function thingsAdapter(ctx: Ctx, project: string): Adapter {
	if (process.platform !== "darwin") throw new Error("Things adapter needs macOS");
	const open = async (command: string, params: Record<string, string | undefined>) => {
		const query = Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join("&");
		const r = await ctx.exec("open", ["-g", `things:///${command}?${query}`]);
		if (r.code !== 0) throw new Error(r.stderr || `open exited ${r.code}`);
	};
	const read = async () => {
		const r = await ctx.exec("osascript", ["-l", "JavaScript", "-e", LIST, project]);
		if (r.code !== 0) throw new Error(r.stderr || `osascript exited ${r.code}`);
		const data = JSON.parse(r.stdout);
		if (data === null) return null; // project not created yet
		if (!Array.isArray(data)) throw new Error("Invalid Things to-do list");
		return data as { id: string; name: string; notes: string; status: string }[];
	};
	return {
		name: "things",
		fields: ["name", "description", "completed"],
		async list() {
			return ((await read()) ?? []).filter((t) => t.status !== "canceled" && t.name.trim()).map((t) => ({ id: t.id, name: t.name.replace(/[\r\n]+/g, " ").trim(), description: t.notes.replace(marker, "") || undefined, completed: t.status === "completed", started_at: null }));
		},
		async create(task) {
			token(); // fail before adding, so a missing token can't leave an unlinked to-do
			const key = encodeURIComponent(task.id), before = await read();
			const find = (todos: typeof before) => todos?.find((t) => t.notes.match(marker)?.[1] === key)?.id;
			const earlier = find(before);
			if (earlier) return earlier;
			const todo = { title: task.name, notes: `${task.description ?? ""}\n\n[dibs:${key}]`, completed: task.completed || undefined };
			// A missing project is created together with its first to-do in one json call, so the to-do can't land in the Inbox.
			if (before) await open("add", { list: project, title: todo.title, notes: todo.notes, completed: task.completed ? "true" : undefined });
			else await open("json", { data: JSON.stringify([{ type: "project", attributes: { title: project, items: [{ type: "to-do", attributes: todo }] } }]) });
			// shortcut: polls up to ~5s for Things to save the new to-do; a slower Things fails this sync, and the next one finds the to-do by its marker.
			for (let i = 0; i < 20; i++) {
				const id = find(await read());
				if (id) return id;
				await new Promise((r) => setTimeout(r, 250));
			}
			throw new Error(`Things did not save "${task.name}"`);
		},
		async linked(id, task) {
			await open("update", { id, "auth-token": token(), notes: task.description ?? "" });
		},
		async update(id, patch) {
			const params = { title: patch.name, notes: "description" in patch ? patch.description ?? "" : undefined, completed: patch.completed === undefined ? undefined : String(patch.completed) };
			if (Object.values(params).every((v) => v === undefined)) return;
			await open("update", { id, "auth-token": token(), ...params });
			// Things applies URLs asynchronously and reports nothing, so re-read and return the fields still unchanged (sync keeps them pending).
			const want = { name: patch.name?.trim(), description: "description" in patch ? patch.description || undefined : undefined, completed: patch.completed };
			const sent = (["name", "description", "completed"] as const).filter((f) => (f === "description" ? "description" in patch : want[f] !== undefined));
			let missing: string[] = sent;
			for (let i = 0; i < 8; i++) {
				const t = (await this.list()).find((x) => x.id === id);
				missing = t ? sent.filter((f) => want[f] !== t[f]) : sent;
				if (!missing.length) return [];
				if (i < 7) await new Promise((r) => setTimeout(r, 250));
			}
			return missing;
		},
	};
}
