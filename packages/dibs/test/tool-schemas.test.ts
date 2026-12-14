import { expect, test, vi } from "vite-plus/test";

// Capture the zod shapes the MCP server registers, without starting a stdio transport.
const captured = vi.hoisted(() => ({ zod: {} as Record<string, Record<string, any>> }));
vi.mock("@modelcontextprotocol/sdk/server/mcp.js", () => ({
	McpServer: class {
		registerTool(name: string, config: any) { captured.zod[name] = config.inputSchema; }
		async connect() {}
	},
}));
vi.mock("@modelcontextprotocol/sdk/server/stdio.js", () => ({ StdioServerTransport: class {} }));
vi.mock("@earendil-works/pi-tui", () => ({ truncateToWidth: (text: string) => text, Text: class { t = ""; setText(t: string) { this.t = t; } render() { return [this.t]; } } }));
vi.mock("@earendil-works/pi-coding-agent", () => ({ getAgentDir: () => `${process.env.HOME}/.pi/agent` }));

const { serveMcp } = await import("../src/cli/mcp.ts");
await serveMcp({} as any);
const { default: extension } = await import("../../../plugins/pi/index.ts");

// Capture the typebox schemas the Pi extension registers.
const piTools: Record<string, any> = {};
extension({
	registerTool: (tool: any) => { piTools[tool.name] = tool.parameters; },
	registerCommand() {},
	registerShortcut() {},
	on() {},
	appendEntry() {},
} as any);

// Field name -> required? For zod, a field is required unless it is optional.
const zodFields = (shape: Record<string, any>) => Object.fromEntries(Object.entries(shape).map(([k, s]) => [k, !s.isOptional()]));
// For typebox, the object's `required` array lists the required keys.
const typeboxFields = (schema: any) => Object.fromEntries(Object.keys(schema.properties).map(k => [k, (schema.required ?? []).includes(k)]));

// Tools only the MCP server exposes. Pi renders its own panel, so it has no todo_panel tool.
const MCP_ONLY = ["todo_panel"];

test("pi and mcp expose the same todo_* tools", () => {
	const mcpTools = Object.keys(captured.zod).filter(n => n.startsWith("todo_")).filter(n => !MCP_ONLY.includes(n)).sort();
	expect(Object.keys(piTools).filter(n => n.startsWith("todo_")).sort()).toEqual(mcpTools);
});

for (const name of Object.keys(piTools)) {
	test(`${name} has the same fields and required fields in mcp (zod) and pi (typebox)`, () => {
		expect(zodFields(captured.zod[name]!)).toEqual(typeboxFields(piTools[name]));
	});
}
