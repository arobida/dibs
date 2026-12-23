// Per-host skill folders and MCP config shapes, read by both setup (init-agent.ts) and verification (agent-verification.ts).
export const agentHosts = ["pi", "claude-code", "codex", "opencode", "cursor"] as const;
export type AgentHost = (typeof agentHosts)[number];

interface HostSpec {
	/** [project folder, home folder] pairs holding skills/dibs/SKILL.md; the first project folder is where setup writes. */
	skills: [string, string][];
	/** JSON MCP config files as [project path, home path]; setup writes the first project path. */
	mcpFiles: [string, string][];
	/** Key in the config object that holds MCP servers. */
	mcpKey: "mcpServers" | "mcp";
	/** Build the dibs entry from the mcp command. */
	entry(mcp: string[]): unknown;
	/** The dibs command (argv) declared by an existing entry. */
	command: (server: any) => unknown;
}

const mcpServers = { mcpKey: "mcpServers", command: (s: any) => [s?.command, ...(Array.isArray(s?.args) ? s.args : [])] } as const;
const none = { mcpFiles: [] as [string, string][], mcpKey: "mcpServers" as const, entry: () => undefined, command: () => undefined };

export const hosts: Record<AgentHost, HostSpec> = {
	pi: { ...none, skills: [] },
	"claude-code": { ...none, ...mcpServers, skills: [[".claude", ".claude"]], mcpFiles: [[".mcp.json", ".claude.json"]] },
	codex: { ...none, skills: [[".agents", ".agents"]] },
	cursor: {
		...mcpServers, skills: [[".cursor", ".cursor"]], mcpFiles: [[".cursor/mcp.json", ".cursor/mcp.json"]],
		entry: (mcp) => ({ command: mcp[0], args: mcp.slice(1), env: { DIBS_AGENT: "cursor" } }),
	},
	opencode: {
		skills: [[".opencode", ".config/opencode"], [".claude", ".claude"], [".agents", ".agents"]],
		mcpFiles: [["opencode.json", ".config/opencode/opencode.json"]], mcpKey: "mcp",
		entry: (mcp) => ({ type: "local", command: mcp, enabled: true, environment: { DIBS_AGENT: "opencode" } }),
		command: (s) => s?.command,
	},
};
