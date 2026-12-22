import type { Ctx } from "./ctx.ts";
import { cpSync, existsSync, mkdirSync, realpathSync, readdirSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { home, isStaleLock, readJsonl, withLock, withLockSync } from "./util.ts";
import { newId } from "./tasks.ts";
import { addId, ensureConfig, readConfig, syncAdapters } from "./config.ts";
import { denied, dibsHome, ensureGlobalHome, registryFile, registryWritable, saveRegistry, toProject } from "./registry.ts";

export * from "./config.ts";
export * from "./registry.ts";
export * from "./links.ts";

// Nearest ancestor with a dibs folder; the home dir and the global dibs home are never projects.
export function findRoot(cwd: string): string | undefined {
	const real = (p: string) => { try { return realpathSync(p); } catch { return resolve(p); } }, skip = real(dibsHome()); // real: cwd is symlink-resolved, DIBS_HOME may not be
	for (let dir = resolve(cwd); ; dir = dirname(dir)) {
		const marked = [".agents/dibs", ".dibs"].some((m) => existsSync(join(dir, m)));
		if (marked && dir !== homedir() && real(join(dir, ".dibs")) !== skip) return dir;
		if (dirname(dir) === dir) return undefined;
	}
}
export const projectRoot = (cwd: string) => findRoot(cwd) ?? resolve(cwd);

export interface Settings { root: string; adapters: Record<string, { sync?: boolean; human?: string }>; file?: string; scope: string; base: string; local: string; name: string; id: string; registered: boolean }

export const localDir = (cwd: string) => existsSync(join(cwd, ".agents", "dibs")) ? join(cwd, ".agents/dibs") : join(cwd, ".dibs");
export const globalDir = (s: { name: string; id: string }) => join(dibsHome(), "projects", `${s.name}.${s.id}`);

// The project's id lives in its local config.json (kept in place across scopes) and keys its projects.jsonl record.
// Scope: forceGlobal > env DIBS_SCOPE > the project's record scope > global config.json > "project".
export function settings(ctx: Ctx, forceGlobal = false): Settings {
	const root = dibsHome(), cwd = projectRoot(ctx.cwd), trusted = ctx.trusted();
	if (forceGlobal && !trusted) throw new Error("--global requires a trusted project");
	const local = localDir(cwd);
	const id: string = (trusted ? readConfig(local).id : undefined) ?? randomUUID();
	const record = readJsonl(join(root, "projects", "projects.jsonl"), toProject).find((p) => p.id === id);
	const globalConfig = readConfig(root);
	const scope = forceGlobal ? "global" : process.env.DIBS_SCOPE || record?.scope || globalConfig.scope || "project";
	if (!["project", "global", "temp"].includes(scope)) throw new Error(`Invalid dibs scope: ${scope}`);
	const name = record?.name ?? basename(cwd);
	// Untrusted projects use a temp store so dibs never writes into them.
	const temp = !trusted && !forceGlobal || scope === "temp";
	// Temp stores use the same layout as project stores, in a per-session folder.
	const base = temp ? join(tmpdir(), "dibs", createHash("sha256").update(ctx.sessionId()).digest("hex"), ".dibs") : scope === "global" ? globalDir({ name, id }) : local;
	const config = { ...globalConfig, ...(base !== local ? readConfig(base) : {}), ...(trusted ? readConfig(local) : {}) };
	let file = process.env.DIBS_FILE || config.file;
	// A project's own config must not point its store outside the project; DIBS_FILE and the global config may.
	if (!process.env.DIBS_FILE && trusted && file && file === readConfig(local).file) {
		const rel = relative(cwd, resolve(ctx.cwd, home(file)));
		if (rel.startsWith("..") || isAbsolute(rel)) throw new Error(`file in ${join(local, "config.json")} must stay inside the project (${file}); set DIBS_FILE or ~/.dibs/config.json for an outside path`);
	}
	return { adapters: config.adapters ?? {}, file, scope: temp ? "temp" : scope, root: cwd, base, local, name, id, registered: !!record };
}

export const helloWorld = (file: string) => JSON.stringify({ id: newId(file, []), name: "Hello World", completed: false, created: new Date().toISOString().slice(0, 10), started_at: null }) + "\n";

// Explicit initialization checks/creates the global dibs directory and creates an empty durable store, never the onboarding task.
export function initStore(ctx: Ctx, global = false): string {
	const trusted = { ...ctx, trusted: () => true };
	const s = settings(trusted, global);
	if (s.scope === "temp") throw new Error("init requires durable storage; unset DIBS_SCOPE=temp");
	const file = storeFile(trusted, s, "");
	mkdirSync(dirname(file), { recursive: true });
	if (!existsSync(file)) writeFileSync(file, "", { flag: "wx", mode: 0o600 });
	return file;
}

// settings + storeFile in one call, with storeFile's side effects.
export function openStore(ctx: Ctx, opts: { global?: boolean } = {}): { file: string; settings: Settings } {
	const s = settings(ctx, opts.global);
	return { file: storeFile(ctx, s), settings: s };
}

// Resolves the todos file, creating the dibs folder, config, list index, project registration and Hello World todo on first use.
export function storeFile(ctx: Ctx, s: Settings, seed?: string): string {
	// ~/.dibs always exists: global config plus the projects registry. Its absence means this run is the installation.
	const installing = !existsSync(join(dibsHome(), "config.json"));
	let homeReady = true;
	try { ensureGlobalHome(); } catch (error) { if (!denied(error)) throw error; homeReady = false; }
	if (s.file) return resolve(ctx.cwd, home(s.file));
	// Temp stores never write into the project or the registry.
	if (s.scope !== "temp") {
		const keepId = () => {
			// The config lock covers a read-only home, where there is no registry lock; an existing id needs none.
			if (!readConfig(s.local).id) {
				mkdirSync(s.local, { recursive: true });
				withLockSync(join(s.local, "config.json"), () => { if (!readConfig(s.local).id) addId(s.local, s.id); });
			}
			// Another process may have written a different id first: adopt it.
			if (readConfig(s.local).id !== s.id) Object.assign(s, settings(ctx, s.scope === "global"));
		};
		const find = () => { const projects = readJsonl(registryFile(), toProject); return { projects, record: projects.find((p) => p.id === s.id) }; };
		// Nothing to change means no lock, so a read-only home still works.
		let registered = readConfig(s.local).id === s.id && find().record?.path === s.root;
		if (!registered && homeReady) try {
			withLockSync(registryFile(), () => {
				keepId();
				const { projects, record } = find();
				// saveRegistry, not append: appending would join a cut-off last line and corrupt the file.
				if (!record) saveRegistry([...projects, { id: s.id, name: s.name, path: s.root, scope: s.scope, created: new Date().toISOString() }]);
				else if (record.path !== s.root) { record.path = s.root; saveRegistry(projects); } // last opened wins: a moved project re-registers
			});
			registered = true;
		} catch (error) { if (!denied(error)) throw error; }
		if (!registered) keepId();
		s.registered = registered;
	}
	const todos = join(s.base, "todos"), file = join(todos, `${s.name}.todos.jsonl`);
	if (existsSync(file)) return file;
	mkdirSync(todos, { recursive: true });
	ensureConfig(s.base);
	// Hello World onboards installation and new permanent stores; other temp stores start empty.
	try { writeFileSync(file, seed ?? (s.scope === "temp" && !installing ? "" : helloWorld(file)), { flag: "wx", mode: 0o600 }); }
	catch (error: any) { if (error.code === "EEXIST") return file; throw error; }
	return file;
}

const migrateTargets = new Set([".dibs", ".agents/dibs"]);
// Lock order everywhere is sync, task, registry, local config: sync holds its lock while it calls task actions.
const lockedFiles = (name: string) => [...syncAdapters.map((a) => join("sync", `${a}.jsonl`)), join("todos", `${name}.todos.jsonl`)];
const withStoreLocks = <T>(base: string, name: string, fn: () => T | Promise<T>): Promise<T> =>
	lockedFiles(name).reduceRight<() => T | Promise<T>>((inner, f) => () => withLock(join(base, f), inner), fn)() as Promise<T>;

// Moves the project store between .dibs and .agents/dibs (todos, config, list index); never overwrites.
export async function migrate(ctx: Ctx, target: string, opts: { dryRun?: boolean } = {}): Promise<string> {
	if (!ctx.trusted()) throw new Error("migrate requires a trusted project");
	if (!migrateTargets.has(target)) throw new Error(`migrate target must be .dibs or .agents/dibs\n  dibs migrate .agents/dibs --yes`);
	const s = settings(ctx);
	if (s.scope !== "project" || s.file) throw new Error("migrate only moves a project-scope dibs folder; use /todos scope to change scope");
	const to = join(projectRoot(ctx.cwd), target);
	if (to === s.base) throw new Error(`Already stored in ${to}`);
	if (existsSync(to)) throw new Error(`${to} already exists`);
	if (opts.dryRun) return `Would move ${s.base} → ${to}`;
	mkdirSync(dirname(to), { recursive: true });
	for (const d of ["todos", "sync"]) mkdirSync(join(s.base, d), { recursive: true });
	// The lock files move with the folder: take them, rename, then drop their copies under the new path.
	await withStoreLocks(s.base, s.name, () => {
		renameSync(s.base, to);
		for (const f of lockedFiles(s.name)) rmSync(join(to, `${f}.lock`), { force: true });
	});
	return `Moved ${s.base} to ${to}`;
}

// Switches scope and moves the todos folder with it; the local config.json (holding the project id) stays put.
export async function setScope(ctx: Ctx, scope: string, opts: { dryRun?: boolean } = {}): Promise<string> {
	if (!ctx.trusted()) throw new Error("scope requires a trusted project");
	if (scope !== "project" && scope !== "global") throw new Error(`Invalid scope: ${scope} (use project or global)`);
	const s = settings(ctx), registry = join(dibsHome(), "projects", "projects.jsonl");
	if (s.file) throw new Error("scope does not apply to an explicit file");
	// A dry run writes nothing, so it must not register the project, only predict whether that would fail.
	if (!opts.dryRun) storeFile(ctx, s); // registers the project and writes its id if needed
	if (!s.registered && (!opts.dryRun || !registryWritable())) throw new Error(`Cannot set scope: the project could not be registered in ${registry}`);
	if ((readJsonl(registry, toProject).find((p) => p.id === s.id)?.scope ?? s.scope) === scope) return `Already ${scope} scope`;
	// Checked before copying: the record update would fail halfway through the move.
	if (!registryWritable()) throw new Error(`Cannot set scope: ${registry} is not writable`);
	// Only a dry run can reach here without a saved id; a random one would name a folder that will never exist.
	const global = globalDir(readConfig(s.local).id === s.id ? s : { name: s.name, id: "<new id>" });
	const [from, to] = scope === "global" ? [s.local, global] : [global, s.local];
	if (!opts.dryRun) for (const d of ["todos", "sync"]) mkdirSync(join(from, d), { recursive: true });
	const dirs = ["todos", "sync"].filter((d) => existsSync(join(from, d)));
	// Empty folders left at the target are fine; anything in them is data that must not be overwritten.
	// A crash can leave a stale lock at the target; it is not data.
	const contents = (d: string) => existsSync(join(to, d)) ? readdirSync(join(to, d)).map((f) => join(to, d, f)) : [];
	const stale = (path: string) => path.endsWith(".lock") && isStaleLock(path);
	for (const d of dirs) if (!contents(d).every(stale)) throw new Error(`${join(to, d)} already exists`);
	if (opts.dryRun) return `Would set scope to ${scope}: move ${dirs.join(", ") || "(empty)"} ${from} → ${to}`;
	mkdirSync(to, { recursive: true });
	ensureConfig(to);
	// The locks stop writers between copy and delete; copy then delete because project and home may be on different disks.
	await withStoreLocks(from, s.name, () => {
		// Taking and releasing a stale lock removes it through the takeover protocol.
		for (const lock of dirs.flatMap(contents).filter(stale)) withLockSync(lock.slice(0, -".lock".length), () => {}, 0);
		for (const d of dirs) if (existsSync(join(to, d))) rmdirSync(join(to, d)); // cpSync refuses even an empty folder; rmdir refuses a filled one
		for (const d of dirs) cpSync(join(from, d), join(to, d), { recursive: true, errorOnExist: true, force: false, filter: (src) => !src.endsWith(".lock") });
		withLockSync(registryFile(), () => {
			const fresh = readJsonl(registry, toProject); // re-read: the snapshot above predates the copy
			fresh.find((p) => p.id === s.id)!.scope = scope;
			saveRegistry(fresh);
		});
		for (const d of dirs) rmSync(join(from, d), { recursive: true, force: true });
	});
	return `Scope set to ${scope}: ${storeFile(ctx, settings(ctx))}`;
}
