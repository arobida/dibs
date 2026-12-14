import type { Ctx } from "./ctx.ts";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
	return `[${t.name}](dibs://${s.id}/${t.id})`;
}

// Writes a task's link into a Markdown file as a list item, so agents never type dibs:// URLs themselves.
// With a heading, the item goes at the end of that section (before the next heading of the same or higher level).
export async function addLink(ctx: Ctx, id: string, file: string, heading?: string): Promise<string> {
	const item = `- ${link(ctx, id)}`, path = resolve(ctx.cwd, file);
	return withLock(path, () => {
	const text = existsSync(path) ? readFileSync(path, "utf8") : "";
	const lines = text.trim() ? text.replace(/\s+$/, "").split("\n") : [];
	const level = (l: string) => l.match(/^(#{1,6})\s/)?.[1].length ?? 0;
	if (!heading) lines.push(item);
	else {
		const want = heading.replace(/^#+\s*/, "").trim();
		const at = lines.findIndex((l) => level(l) && l.replace(/^#+\s*/, "").trim() === want);
		if (at < 0) throw new Error(`No heading "${want}" in ${file}`);
		let end = lines.findIndex((l, i) => i > at && level(l) && level(l) <= level(lines[at]));
		if (end < 0) end = lines.length;
		while (end > at + 1 && !lines[end - 1].trim()) end--;
		lines.splice(end, 0, item);
	}
	writeFileSync(path, lines.join("\n") + "\n");
	return `Added ${item} to ${file}`;
	});
}

// Looks the project up in the registry and reads its store; never a stale copy at an old path.
export function resolveLink(url: string): string {
	// Accepts a bare URL or todo_link's own `[name](dibs://...)` output.
	const m = url.trim().match(/^(?:\[[^\]]*\]\()?dibs:\/\/([\w-]+)\/([\w-]+)\)?$/);
	if (!m) throw new Error(`Invalid dibs URL: ${url}`);
	const p = readJsonl(registryFile(), toProject).find((r) => r.id === m[1]);
	if (!p) throw new Error(`Unknown project: ${m[1]}`);
	const local = localDir(p.path);
	if (!existsSync(p.path) || readConfig(local).id !== p.id) throw new Error(`Project ${p.id} is no longer at ${p.path}; run dibs in its new location to update the registry`);
	const t = findTask(join(p.scope === "global" ? globalDir(p) : local, "todos", `${p.name}.todos.jsonl`), m[2]);
	return `${t.name}\nState: ${t.completed ? "completed" : t.started_at ? "started" : "open"}\nResult: ${t.result ?? ""}`;
}
