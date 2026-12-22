import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
// Pinned to this install's version so editors validate against the options it supports. scripts/bump.ts tags releases <name>@<version>.
export { version };
export const schemaUrl = `https://raw.githubusercontent.com/arobida/dibs/v${version}/packages/dibs/schema.json`;

// JSONC: drops comments, then trailing commas (second pass catches a comma that sat before a comment); strings are kept as-is.
const stripJsonc = (t: string) => t.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\/|,(\s*[}\]])/g, (_m, str, close) => str ?? close ?? "");
export function parseJsonc(text: string, path: string): any {
	if (!text.trim()) return {};
	let config: any;
	try { config = JSON.parse(stripJsonc(stripJsonc(text))); } catch (error: any) { throw new Error(`Invalid JSON in ${path}: ${error.message}`); }
	if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error(`${path} must hold a JSON object`);
	return config;
}

export const writeConfig = (dir: string, config: object) => writeFileSync(join(dir, "config.json"), JSON.stringify({ $schema: schemaUrl, ...config }, null, 2) + "\n");
export const ensureConfig = (dir: string) => { readConfig(dir); if (!existsSync(join(dir, "config.json"))) writeConfig(dir, {}); };

// Adapters that sync. Each has a link file, sync/<name>.jsonl, whose lock scope and migrate take before moving a store.
export const syncAdapters = ["things"] as const;

const adapterOk = (k: string, v: any) =>
	["dex", "things"].includes(k) && !!v && typeof v === "object" &&
	(v.sync === undefined || typeof v.sync === "boolean") &&
	(v.human === undefined || (typeof v.human === "string" && !!v.human.trim()));
function checkAdapters(adapters: any, path: string) {
	if (adapters === undefined) return;
	if (typeof adapters !== "object" || Array.isArray(adapters) || !Object.entries(adapters).every(([k, v]) => adapterOk(k, v))) throw new Error(`Invalid adapters in ${path}`);
}

// <dir>/config.json (JSONC). Keeps "$schema" pointed at this version.
export function readConfig(dir: string): { adapters?: Record<string, { sync?: boolean; human?: string }>; file?: string; scope?: string; id?: string } {
	const path = join(dir, "config.json");
	let text: string;
	try { text = readFileSync(path, "utf8"); }
	catch (error: any) { if (error.code === "ENOENT") return {}; throw new Error(`Cannot read ${path}: ${error.message}`); }
	const config = parseJsonc(text, path);
	if (config.backend !== undefined) throw new Error(`"backend" was replaced by "adapters" in ${path}`);
	checkAdapters(config.adapters, path);
	if (config.file !== undefined && (typeof config.file !== "string" || !config.file.trim())) throw new Error(`Invalid file in ${path}`);
	if (config.scope !== undefined && !["project", "global", "temp"].includes(config.scope)) throw new Error(`Invalid scope in ${path}`);
	if (config.id !== undefined && (typeof config.id !== "string" || !/^[\w-]+$/.test(config.id))) throw new Error(`Invalid id in ${path}`);
	return config;
}

// Adds the project id to an existing config by text insert after the opening brace, keeping comments.
export function addId(dir: string, id: string) {
	const path = join(dir, "config.json"), config = readConfig(dir);
	if (!existsSync(path)) return writeConfig(dir, { id });
	const text = readFileSync(path, "utf8");
	if (!text.trim()) return writeConfig(dir, { id });
	const comma = Object.keys(config).length ? "," : "";
	writeFileSync(path, text.replace(/^(\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*)\{/, `$1{\n  "id": ${JSON.stringify(id)}${comma}`));
}
