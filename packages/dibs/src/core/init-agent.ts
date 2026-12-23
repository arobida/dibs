import { accessSync, chmodSync, constants, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { ask } from "./util.ts";
import { parseJsonc } from "./store.ts";
import type { Ctx } from "./ctx.ts";
import { agentChecks, agentSetupInstruction } from "./agent-verification.ts";
import { at, hosts, type AgentHost } from "./agents.ts";

const here = dirname(fileURLToPath(import.meta.url));
const shippedSkill = () => readFileSync(join(here, "../../skills/dibs/SKILL.md"));
const lstat = (path: string) => lstatSync(path, { throwIfNoEntry: false });

// manual: a rewrite would replace a symlink or drop comments, so the user edits the file.
function readAgentConfig(path: string): { config: any; manual: boolean } {
	const text = existsSync(path) ? readFileSync(path, "utf8") : undefined;
	let manual = !!lstat(path)?.isSymbolicLink();
	if (text?.trim()) try { JSON.parse(text); } catch { manual = true; }
	return { config: text === undefined ? {} : parseJsonc(text, path), manual };
}

const isObject = (value: unknown): value is Record<string, any> => !!value && typeof value === "object" && !Array.isArray(value);
// The agent's project MCP config files that exist (a dangling symlink counts).
const projectConfigs = (cwd: string, agent: AgentHost) => hosts[agent].mcpFiles.map(([project]) => join(cwd, project)).filter(lstat);

function writeAgentConfig(path: string, config: object) {
	const mode = statSync(path, { throwIfNoEntry: false })?.mode;
	const temp = `${path}.${randomUUID()}.tmp`;
	try {
		writeFileSync(temp, `${JSON.stringify(config, null, 2)}\n`, { flag: "wx", mode: 0o600 });
		if (mode !== undefined) chmodSync(temp, mode & 0o777);
		renameSync(temp, path);
	} finally { if (existsSync(temp)) unlinkSync(temp); }
}

export interface AgentSetupResult {
	status: "pending" | "configured" | "error" | "unchanged";
	message: string;
	changedPaths: string[];
}

// Prefer a globally installed `dibs` binary on PATH (fast, offline, no stale npx cache); fall back to `npx -y @dibs.ai/dibs@latest`.
export function mcpCommand(pathEnv = process.env.PATH ?? ""): string[] {
	const names = process.platform === "win32" ? ["dibs.cmd", "dibs.exe", "dibs"] : ["dibs"];
	for (const dir of pathEnv.split(delimiter).filter(Boolean)) {
		if (/(?:^|[\\/])node_modules[\\/]\.bin$/.test(dir)) continue;
		for (const name of names) {
			try {
				accessSync(join(dir, name), constants.X_OK);
				return ["dibs", "mcp"];
			} catch {}
		}
	}
	return ["npx", "-y", "@dibs.ai/dibs@latest", "mcp"];
}

async function confirmSetup(agent: AgentHost): Promise<string | undefined> {
	const scope = ["pi", "claude-code", "codex"].includes(agent) ? "USER/global agent configuration (Codex also writes a project skill)" : "project skill and MCP files";
	return ask(`Set up dibs for ${agent}? Changes ${scope}; downstream security prompts are not bypassed.\n[y/N] `);
}

export async function initAgent(ctx: Ctx, agent: AgentHost | undefined, options: {
	consent?: boolean; interactive: boolean; confirm?: () => Promise<string | undefined>;
}): Promise<AgentSetupResult> {
	const changedPaths: string[] = [];
	const result = (status: AgentSetupResult["status"], message: string): AgentSetupResult => ({ status, message, changedPaths });
	if (!agent) return result("pending", agentSetupInstruction());
	const instruction = agentSetupInstruction(agent);
	const checks = agentChecks(ctx.cwd, agent);
	if (!options.consent && checks.some(c => c.name === "agent-config" && /(?:present:|configured in)/.test(c.message))) return result("unchanged", `Existing agent configuration preserved. ${instruction}`);
	if (!options.consent) {
		if (!options.interactive) return result("pending", instruction);
		const answer = (await (options.confirm ?? (() => confirmSetup(agent)))())?.trim().toLowerCase();
		if (answer !== "y" && answer !== "yes") return result("pending", `Agent setup deferred; no agent files changed. ${instruction}`);
	}
	let command = "agent setup";
	try {
		const exec = async (cmd: string, args: string[]) => {
			command = `${cmd} ${args.join(" ")}`;
			const response = await ctx.exec(cmd, args);
			if (response.code !== 0) throw Object.assign(new Error("command failed"), { code: response.code });
		};
		if (agent === "pi") await exec("pi", ["install", "npm:@dibs.ai/pi"]);
		else if (agent === "claude-code") {
			command = "claude plugin marketplace add arobida/dibs";
			const added = await ctx.exec("claude", ["plugin", "marketplace", "add", "arobida/dibs"]);
			if (added.code === 127) throw Object.assign(new Error("command failed"), { code: 127 });
			await exec("claude", ["plugin", "install", "dibs@dibs"]);
		} else {
			const skill = join(ctx.cwd, hosts[agent].skills[0][0], "skills/dibs/SKILL.md");
			if (!existsSync(skill)) {
				const content = shippedSkill();
				mkdirSync(dirname(skill), { recursive: true });
				try { writeFileSync(skill, content, { flag: "wx" }); changedPaths.push(skill); }
				catch (error: any) { if (error.code !== "EEXIST") throw error; }
			}
			const mcp = mcpCommand();
			if (agent === "codex") {
				command = "codex mcp list --json";
				const listed = await ctx.exec("codex", ["mcp", "list", "--json"]);
				if (listed.code !== 0) throw Object.assign(new Error("Cannot inspect Codex MCP configuration"), { code: listed.code });
				const servers: unknown = JSON.parse(listed.stdout);
				if (!Array.isArray(servers) || servers.some(server => !server || typeof server.name !== "string")) throw new Error("Invalid Codex MCP configuration");
				if (servers.some(server => server.name === "dibs")) return result("pending", "Project skill preserved/installed. Existing dibs MCP server preserved; review it in Codex before making changes. Restart Codex; runtime tools remain unverified.");
				await exec("codex", ["mcp", "add", "dibs", "--env", "DIBS_AGENT=codex", "--", ...mcp]);
			} else {
				const { mcpFiles, mcpKeys: keys } = hosts[agent], key = keys[0];
				const files = projectConfigs(ctx.cwd, agent);
				if (!files.length) files.push(join(ctx.cwd, mcpFiles[0][0]));
				for (const file of files) {
					const { config } = readAgentConfig(file);
					if (!isObject(config) || keys.some(k => at(config, k) !== undefined && !isObject(at(config, k)))) return result("pending", `Invalid MCP object; ${file} preserved. Repair manually, then rerun init. Runtime tools unverified.`);
					if (keys.some(k => Object.hasOwn(at(config, k) ?? {}, "dibs"))) return result("pending", `Existing dibs MCP entry in ${file} preserved; review conflicts manually. Restart the host; runtime tools unverified.`);
				}
				const path = files[0], { config, manual } = readAgentConfig(path);
				if (manual) return result("pending", `${path} is a symlink or has comments or trailing commas; left unchanged. Add this under "${key}" by hand, then restart ${agent}:\n"dibs": ${JSON.stringify(hosts[agent].entry(mcp), null, 2)}`);
				key.split(".").reduce((o, k) => o[k] ??= {}, config).dibs = hosts[agent].entry(mcp);
				mkdirSync(dirname(path), { recursive: true });
				writeAgentConfig(path, config);
				changedPaths.push(path);
			}
		}
		const panelHint = agent === "opencode"
			? " Skill and MCP setup only; no TUI panel. Add {\"plugins\":[\"@dibs.ai/opencode\"]} to cli.json for the panel (see plugins/opencode/README.md)."
			: agent === "cursor"
				? " Skill and MCP setup only; no native panel installed. cursor-agent loads the MCP server only after you approve it: run `cursor-agent mcp enable dibs` in this folder."
				: agent === "codex"
					? " Skill and MCP setup only; no native panel installed."
					: "";
		return result("configured", `Setup commands/files completed; not proof of installed or runtime tools. ${agent === "pi" ? "Run /reload in Pi" : `Restart ${agent}`}.${panelHint}`);
	} catch (error: any) {
		const missing = error?.code === 127 ? " Executable not found on PATH." : "";
		return result("error", `Agent setup failed during ${command}.${missing} Check executable availability, permissions and host security prompts, then retry with --install-agent. Subprocess output withheld. Existing conflicting or malformed configuration was not replaced. Storage initialization was saved; no rollback performed.`);
	}
}

// Inverse of initAgent: runs the matching removal command or deletes the skill folder and the dibs MCP entry. Other servers/keys and the config file itself are kept.
export async function removeAgent(ctx: Ctx, agent: AgentHost, options: { dryRun?: boolean } = {}): Promise<AgentSetupResult> {
	const changedPaths: string[] = [];
	const done: string[] = [];
	const manual: string[] = [];
	const kept: string[] = [];
	const dry = !!options.dryRun;
	let command = "agent removal";
	try {
		const run = async (cmd: string, args: string[], tolerate = false) => {
			command = `${cmd} ${args.join(" ")}`;
			done.push(command);
			if (dry) return;
			const response = await ctx.exec(cmd, args);
			if (response.code !== 0 && !tolerate) throw Object.assign(new Error("command failed"), { code: response.code });
		};
		if (agent === "pi") await run("pi", ["remove", "npm:@dibs.ai/pi"]);
		else if (agent === "claude-code") {
			await run("claude", ["plugin", "uninstall", "dibs@dibs"]);
			await run("claude", ["plugin", "marketplace", "remove", "dibs"], true);
		} else {
			const skill = join(ctx.cwd, hosts[agent].skills[0][0], "skills/dibs");
			const file = join(skill, "SKILL.md");
			const folder = lstat(skill), found = folder?.isDirectory() ? lstat(file) : undefined;
			// Symlinks are the user's own arrangement, so they stay too.
			const shipped = !!found?.isFile() && readFileSync(file).equals(shippedSkill());
			if (folder && !folder.isDirectory()) kept.push(`Kept ${skill} (not a folder dibs created); delete it by hand.`);
			else if (found && !shipped) kept.push(`Kept ${file} (not an unchanged copy of the shipped skill); delete it by hand.`);
			else if (folder) {
				const empty = readdirSync(skill).every(name => shipped && name === "SKILL.md");
				if (shipped && !dry) unlinkSync(file);
				if (empty && !dry) rmdirSync(skill);
				if (empty) changedPaths.push(skill);
				else if (shipped) changedPaths.push(file);
			}
			if (agent === "codex") await run("codex", ["mcp", "remove", "dibs"]);
			else for (const path of projectConfigs(ctx.cwd, agent).filter(existsSync)) {
				const { config, manual: byHand } = readAgentConfig(path);
				const keys = hosts[agent].mcpKeys.filter(k => isObject(at(config, k)) && Object.hasOwn(at(config, k), "dibs"));
				if (!keys.length) continue;
				if (byHand) { manual.push(`${path} is a symlink or has comments or trailing commas; left unchanged. Delete the "dibs" entry under ${keys.map(k => `"${k}"`).join(" and ")} by hand.`); continue; }
				for (const key of keys) {
					delete at(config, key).dibs;
					// Setup may have added the nested "servers" object, so an empty one goes too.
					if (key === "mcp.servers" && !Object.keys(config.mcp.servers).length) delete config.mcp.servers;
				}
				if (!dry) writeAgentConfig(path, config);
				changedPaths.push(path);
			}
		}
		const notes = [...kept, ...manual];
		const what = [...done, ...changedPaths].join(", ") || (notes.length ? "" : "nothing to remove");
		const removed = what ? [`${dry ? "Would remove" : "Removed"} dibs from ${agent}: ${what}.`] : [];
		return { status: dry || manual.length ? "pending" : "configured", message: [...removed, ...notes].join("\n"), changedPaths };
	} catch (error: any) {
		return { status: "error", message: `Agent removal failed during ${command}.${error?.code === 127 ? " Executable not found on PATH." : ""}`, changedPaths };
	}
}
