import { accessSync, constants, existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { ensureConfig } from "./config.ts";

// One line of ~/.dibs/projects/projects.jsonl.
export interface Project { id: string; name: string; path: string; scope: string; created: string }
export const toProject = (r: Record<string, unknown>): Project => {
	for (const k of ["id", "name", "path", "scope", "created"]) if (typeof r[k] !== "string") throw new Error(`bad ${k}`);
	return r as unknown as Project;
};

// A sandbox or read-only home: registration is skipped, not fatal.
export const denied = (error: any) => ["EACCES", "EPERM", "EROFS"].includes(error?.code);

export const dibsHome = () => process.env.DIBS_HOME || join(homedir(), ".dibs");

export interface GlobalHomeStatus { dir: string; existed: boolean; created: boolean }

export function globalHomeReady(root = dibsHome()): boolean {
	return existsSync(root) && existsSync(join(root, "config.json")) && existsSync(join(root, "projects", "projects.jsonl"));
}

// Ensures ~/.dibs (or DIBS_HOME) has config.json and projects/projects.jsonl without overwriting existing files.
export function ensureGlobalHome(): GlobalHomeStatus {
	const dir = dibsHome();
	const existed = globalHomeReady(dir);
	mkdirSync(join(dir, "projects"), { recursive: true });
	ensureConfig(dir);
	// "wx": a concurrent first run must not truncate a registry that already has records.
	try { writeFileSync(join(dir, "projects", "projects.jsonl"), "", { flag: "wx" }); }
	catch (error: any) { if (error.code !== "EEXIST") throw error; }
	return { dir, existed, created: !existed };
}

export const registryFile = () => join(dibsHome(), "projects", "projects.jsonl");
// A missing folder is writable if its nearest existing parent is; writes nothing.
export function registryWritable(): boolean {
	let folder = dirname(registryFile());
	while (!existsSync(folder)) folder = dirname(folder);
	try { accessSync(folder, constants.W_OK | constants.X_OK); return true; } catch { return false; }
}
export function saveRegistry(projects: Project[]) {
	const temp = `${registryFile()}.${randomUUID()}.tmp`;
	writeFileSync(temp, projects.map((p) => JSON.stringify(p) + "\n").join("")); renameSync(temp, registryFile());
}
