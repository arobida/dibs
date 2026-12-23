import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type { DoctorCheck } from "./doctor.ts";
import { parseJsonc } from "./store.ts";

import { agentHosts, at, hosts, type AgentHost } from "./agents.ts";
export { agentHosts, type AgentHost };
const known = (value: string | undefined): value is AgentHost => (agentHosts as readonly string[]).includes(value ?? "");
export function agentFromClient(name: string | undefined): AgentHost | undefined {
	if (name?.includes("codex")) return "codex";
	if (name === "cursor-vscode") return "cursor";
	return known(name) ? name : undefined;
}
export function detectAgent(override?: string): AgentHost | undefined {
	if (override !== undefined) {
		if (!known(override)) throw new Error("Unsupported agent; use --agent pi|claude-code|codex|opencode|cursor");
		return override;
	}
	if (process.env.PI_CODING_AGENT === "true" || process.env.AI_AGENT === "pi") return "pi";
	if (process.env.CLAUDECODE) return "claude-code";
	if (process.env.CODEX_THREAD_ID) return "codex";
	return known(process.env.DIBS_AGENT) ? process.env.DIBS_AGENT : undefined;
}

export function agentSetupInstruction(agent?: AgentHost): string {
	const consent = "Ask for user consent before installing or changing agent configuration. ";
	if (agent) return `${consent}Run dibs init --agent ${agent} --install-agent (or dibs setup ${agent}) after consent, then ${agent === "pi" ? "/reload in Pi" : `restart ${agent}`}. Commands/configuration do not prove runtime tool registration.`;
	return "Ask for user consent first, then select --agent pi|claude-code|codex|opencode|cursor and run dibs init --agent <host> --install-agent (or dibs setup <host>).";
}

export function isDibsMcpCommand(command: unknown): boolean {
	if (!Array.isArray(command) || !command.length || command.some((x) => typeof x !== "string" || !x)) return false;
	const bin = basename(command[0]).replace(/\.(?:cmd|exe)$/i, "").toLowerCase();
	const rest = command.slice(1);
	if (bin === "dibs") return rest.length === 1 && rest[0] === "mcp";
	if (["npx", "bunx", "pnpx", "vpx"].includes(bin)) {
		const args = rest.filter((x) => x !== "-y" && x !== "--yes" && x !== "--");
		return args.length === 2 && /^@dibs\.ai\/dibs(?:@[^\s]+)?$/.test(args[0]) && args[1] === "mcp";
	}
	return false;
}

// Only bounded, documented locations are inspected; configuration never proves runtime registration.
export function agentChecks(cwd: string, agent?: AgentHost): DoctorCheck[] {
	const checks: DoctorCheck[] = [];
	const add = (status: DoctorCheck["status"], message: string) => checks.push({ name: "agent-config", status, message });
	const readJson = (path: string): any => {
		let text: string;
		try { text = readFileSync(path, "utf8"); }
		catch (error: any) {
			if (error.code !== "ENOENT") add("warn", `Agent configuration unreadable or invalid: ${path}`);
			return undefined;
		}
		try { return parseJsonc(text, path); }
		catch {
			add("warn", `Agent configuration unreadable or invalid: ${path}`);
			return undefined;
		}
	};
	let evidence = false;
	if (agent === "pi") {
		for (const path of [join(process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent"), "settings.json"), join(cwd, ".pi", "settings.json")]) {
			const config = readJson(path);
			if (!config) continue;
			if (config.packages !== undefined && !Array.isArray(config.packages)) { add("warn", `Invalid Pi packages configuration: ${path}`); continue; }
			for (const entry of config.packages ?? []) {
				const source = typeof entry === "string" ? entry : entry?.source;
				if (typeof source !== "string") continue;
				let matches = /^npm:@dibs\.ai\/pi(?:@[^\s]+)?$/.test(source);
				if (!matches && /^(?:\/|\.\.?\/|~\/)/.test(source)) {
					const local = source.startsWith("~/") ? join(homedir(), source.slice(2)) : resolve(dirname(path), source);
					matches = readJson(join(local, "package.json"))?.name === "@dibs.ai/pi";
				}
				if (!matches) continue;
				evidence = true;
				add("warn", `Pi dibs package configured in ${path}; package installation and extension resource filters are not verified. Configuration is not proof the extension is loaded.`);
			}
		}
	} else if (agent) {
		if (agent === "claude-code") {
			const path = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "plugins/installed_plugins.json");
			const config = readJson(path);
			if (config?.plugins && Object.hasOwn(config.plugins, "dibs@dibs")) {
				evidence = true;
				add("warn", `Claude dibs plugin configured in ${path}; installation and runtime loading not verified.`);
				const hooks = [config.plugins["dibs@dibs"]].flat().map((e: any) => typeof e?.installPath === "string" ? readJson(join(e.installPath, "hooks/hooks.json")) : undefined);
				const has = hooks.some((h) => (h?.hooks?.SessionStart ?? []).some((g: any) => (g.hooks ?? []).some((x: any) => /\bprime\b/.test(x?.command ?? ""))));
				add(has ? "pass" : "warn", has ? "dibs SessionStart hook (dibs prime) present in the installed plugin." : "dibs SessionStart hook (dibs prime) not found in the installed plugin; update the plugin.");
			}
		}
		const paths = hosts[agent].skills.flatMap(([project, home]) => [join(cwd, project, "skills/dibs/SKILL.md"), join(homedir(), home, "skills/dibs/SKILL.md")]);
		for (const path of paths) {
			try {
				readFileSync(path, "utf8"); evidence = true;
				add("pass", `dibs skill file present: ${path}; contents and runtime loading not verified.`);
			} catch (error: any) { if (error.code !== "ENOENT") add("warn", `Skill unreadable: ${path}`); }
		}
		if (agent === "codex") {
			const codexConfig = join(process.env.CODEX_HOME || join(homedir(), ".codex"), "config.toml");
			try {
				const text = readFileSync(codexConfig, "utf8");
				if (/^\s*\[mcp_servers\.dibs\]\s*(?:#.*)?$/m.test(text)) {
					evidence = true;
					add("pass", `dibs MCP declaration present: ${codexConfig}; enabled state, installed package and live tools not verified.`);
				}
			} catch (error: any) { if (error.code !== "ENOENT") add("warn", `Agent configuration unreadable or invalid: ${codexConfig}`); }
		}
		const { mcpFiles, mcpKeys, command: declared } = hosts[agent];
		const configs = mcpFiles.flatMap(([project, home]) => [join(cwd, project), join(homedir(), home)]);
		for (const path of configs) {
			const config = readJson(path);
			const server = mcpKeys.map((key) => at(config, key)?.dibs).find((entry) => isDibsMcpCommand(declared(entry)));
			if (server) {
				evidence = true;
				add(server?.enabled === false || server?.disabled === true ? "warn" : "pass", `dibs MCP declaration present: ${path}; enabled state, installed package and live tools not verified.`);
			}
		}
		if (agent === "opencode") {
			// opencode has no project cli.json.
			const path = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode/cli.json");
			const plugins = readJson(path)?.plugins;
			if (Array.isArray(plugins)) {
				for (const plugin of plugins) {
					const entry = typeof plugin === "string" ? plugin : plugin?.package;
					if (typeof entry !== "string") continue;
					let matches = /^@dibs\.ai\/opencode(?:@[^\s]+)?$/.test(entry);
					if (!matches && /^(?:\/|\.\.?\/|~\/)/.test(entry)) {
						const local = entry.startsWith("~/") ? join(homedir(), entry.slice(2)) : resolve(dirname(path), entry);
						matches = readJson(join(local, "package.json"))?.name === "@dibs.ai/opencode";
					}
					if (!matches) continue;
					evidence = true;
					add("pass", `opencode dibs TUI plugin configured in ${path}; installation and runtime loading not verified.`);
				}
			}
		}
	}
	if (!evidence) add("warn", `No dibs agent configuration evidence found${agent ? ` for ${agent}` : " (host unknown)"}. ${agentSetupInstruction(agent)}`);
	checks.push({ name: "agent-runtime", status: "warn", message: "Current-session tool registration unknown. The agent must check its available todo_list, todo_create, todo_edit, todo_status, todo_link, todo_link_add, todo_link_resolve and todo_wait tool inventory without invoking task tools or syncing. Filesystem configuration is not proof of installed packages or loaded tools." });
	return checks;
}
