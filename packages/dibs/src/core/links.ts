import type { Ctx } from "./ctx.ts";
import { accessSync, chmodSync, constants, existsSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { readJsonl, withLock } from "./util.ts";
import { findId, listTasks } from "./tasks.ts";
import { readConfig } from "./config.ts";
import { registryFile, toProject } from "./registry.ts";
import { globalDir, localDir, settings, storeFile } from "./store.ts";

const findTask = (file: string, id: string): any => {
	const items = listTasks(file);
	return items.find((t: any) => t.id === findId(items, id, file));
};

// `[name](dibs://<project-id>/<task-id>)`; only registered stores can be resolved later.
export function link(ctx: Ctx, id: string): string {
	const s = settings(ctx);
	if (s.scope === "temp" || s.file) throw new Error(`Cannot link: ${s.file ? "explicit-file" : "temp-scope"} stores are not registered, so the link could never be resolved`);
	const t = findTask(storeFile(ctx, s), id);
	if (!s.registered) throw new Error(`Cannot link: this project is not registered, so the link could not be resolved later. ${registryFile()} is not writable; run any dibs command where it is writable, for example outside a sandbox, to register it.`);
	return `[${t.name.replace(/[\\[\]]/g, "\\$&")}](dibs://${s.id}/${t.id})`;
}

// Heading level of each line; 0 for other lines and for anything inside a code fence.
function headingLevels(lines: string[]): number[] {
	let fence = "";
	return lines.map((l) => {
		const [, mark = "", info = ""] = l.match(/^ {0,3}(`{3,}|~{3,})(.*?)\r?$/) ?? [];
		if (fence) { if (mark.startsWith(fence) && !info.trim()) fence = ""; return 0; }
		if (mark && !(mark[0] === "`" && info.includes("`"))) { fence = mark; return 0; }
		return l.match(/^(#{1,6})\s/)?.[1].length ?? 0;
	});
}

// Temp file and rename, so a failed write cannot cut the document short.
function replaceFile(path: string, text: string): void {
	if (!existsSync(path)) return writeFileSync(path, text);
	const target = realpathSync(path), temp = `${target}.${randomUUID()}.tmp`;
	accessSync(target, constants.W_OK); // rename would replace a read-only file
	try {
		writeFileSync(temp, text, { flag: "wx", mode: 0o600 });
		chmodSync(temp, statSync(target).mode & 0o7777);
		renameSync(temp, target);
	} finally { rmSync(temp, { force: true }); }
}

// Writes a task's link into a Markdown file as a list item, so agents never type dibs:// URLs themselves.
// With a heading, the item goes at the end of that section (before the next heading of the same or higher level).
export async function addLink(ctx: Ctx, id: string, file: string, heading?: string): Promise<string> {
	const item = `- ${link(ctx, id)}`, path = resolve(ctx.cwd, file);
	return withLock(path, () => {
	const text = existsSync(path) ? readFileSync(path, "utf8") : "";
	const lines = text.trim() ? text.replace(/\s+$/, "").split("\n") : [];
	const levels = headingLevels(lines);
	if (!heading) lines.push(item);
	else {
		const want = heading.replace(/^#+\s*/, "").trim();
		const at = lines.findIndex((l, i) => levels[i] && l.replace(/^#+\s*/, "").trim() === want);
		if (at < 0) throw new Error(`No heading "${want}" in ${file}`);
		let end = levels.findIndex((n, i) => i > at && n && n <= levels[at]);
		if (end < 0) end = lines.length;
		while (end > at + 1 && !lines[end - 1].trim()) end--;
		lines.splice(end, 0, item);
	}
	replaceFile(path, lines.join("\n") + "\n");
	return `Added ${item} to ${file}`;
	});
}

// Reads this copy's store when it has the link's project id (worktrees share it), else the registered one; never a stale copy at an old path.
export function resolveLink(url: string, ctx?: Ctx): string {
	// Only the end is read, so a bare URL and a Markdown link with any label both work.
	const m = url.trim().match(/dibs:\/\/([\w-]+)\/([\w-]+)\)?$/);
	if (!m) throw new Error(`Invalid dibs URL: ${url}`);
	const s = ctx && settings(ctx);
	let file: string;
	// Explicit-file and temp stores never have links, so those go through the registry.
	if (s?.id === m[1] && !s.file && s.scope !== "temp") file = join(s.base, "todos", `${s.name}.todos.jsonl`);
	else {
		const p = readJsonl(registryFile(), toProject).find((r) => r.id === m[1]);
		if (!p) throw new Error(`Unknown project: ${m[1]}`);
		const local = localDir(p.path);
		if (!existsSync(p.path) || readConfig(local).id !== p.id) throw new Error(`Project ${p.id} is no longer at ${p.path}; run dibs in its new location to update the registry`);
		file = join(p.scope === "global" ? globalDir(p) : local, "todos", `${p.name}.todos.jsonl`);
	}
	const t = findTask(file, m[2]);
	return `${t.name}\nState: ${t.completed ? "completed" : t.started_at ? "started" : "open"}\nResult: ${t.result ?? ""}`;
}
