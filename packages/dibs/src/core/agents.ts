// Per-host skill folders and MCP config shapes, read by both setup (init-agent.ts) and verification (agent-verification.ts).
export const agentHosts = ["pi", "claude-code", "codex", "opencode", "cursor"] as const;
export type AgentHost = (typeof agentHosts)[number];

interface HostSpec {
	/** [project folder, home folder] pairs holding skills/dibs/SKILL.md; the first project folder is where setup writes. */
	skills: [string, string][];
	/** JSON MCP config files as [project path, home path]; setup writes the first project path that exists, else the first. */
	mcpFiles: [string, string][];
	/** Dot paths in the config object that hold MCP servers; setup writes the first, the rest are older shapes. */
	mcpKeys: string[];
	/** Build the dibs entry from the mcp command. */
	entry(mcp: string[]): unknown;
	/** The dibs command (argv) declared by an existing entry. */
	command: (server: any) => unknown;
}

const mcpServers = { mcpKeys: ["mcpServers"], command: (s: any) => [s?.command, ...(Array.isArray(s?.args) ? s.args : [])] };
const none = { mcpFiles: [] as [string, string][], mcpKeys: [] as string[], entry: () => undefined, command: () => undefined };

export const hosts: Record<AgentHost, HostSpec> = {
	pi: { ...none, skills: [] },
	"claude-code": { ...none, ...mcpServers, skills: [[".claude", ".claude"]], mcpFiles: [[".mcp.json", ".claude.json"]] },
	codex: { ...none, skills: [[".agents", ".agents"]] },
	cursor: {
		...mcpServers, skills: [[".cursor", ".cursor"], [".agents", ".agents"], [".claude", ".claude"], [".codex", ".codex"]], mcpFiles: [[".cursor/mcp.json", ".cursor/mcp.json"]],
		entry: (mcp) => ({ command: mcp[0], args: mcp.slice(1), env: { DIBS_AGENT: "cursor" } }),
	},
	opencode: {
		skills: [[".opencode", ".config/opencode"], [".claude", ".claude"], [".agents", ".agents"]],
		mcpFiles: [["opencode.json", ".config/opencode/opencode.json"], ["opencode.jsonc", ".config/opencode/opencode.jsonc"]], mcpKeys: ["mcp.servers", "mcp"],
		entry: (mcp) => ({ type: "local", command: mcp, environment: { DIBS_AGENT: "opencode" } }),
		command: (s) => s?.command,
	},
};

/** The value at a dot path such as "mcp.servers". */
export const at = (config: any, path: string): any => path.split(".").reduce((o, key) => o?.[key], config);
