import { expect, test, vi } from "vite-plus/test";

// Capture the arktype schemas the MCP server registers, without starting a stdio transport.
const captured = vi.hoisted(() => ({ zod: {} as Record<string, any>, hints: {} as Record<string, any> }));
vi.mock("@modelcontextprotocol/server", () => ({
	McpServer: class {
		registerTool(name: string, config: any) { captured.zod[name] = config.inputSchema; captured.hints[name] = config.annotations; }
		async connect() {}
	},
	WebStandardStreamableHTTPServerTransport: class {},
}));
vi.mock("@modelcontextprotocol/server/stdio", () => ({ StdioServerTransport: class {} }));
vi.mock("@earendil-works/pi-tui", () => ({ truncateToWidth: (text: string) => text, Text: class { t = ""; setText(t: string) { this.t = t; } render() { return [this.t]; } } }));
vi.mock("@earendil-works/pi-coding-agent", () => ({ getAgentDir: () => `${process.env.HOME}/.pi/agent` }));

const { serveMcp } = await import("../src/cli/mcp.ts");
await serveMcp({} as any);
const { default: extension } = await import("../../../plugins/pi/index.ts");

// Capture the typebox schemas the Pi extension registers.
const piTools: Record<string, any> = {}, piHints: Record<string, any> = {};
extension({
	registerTool: (tool: any) => { piTools[tool.name] = tool.parameters; piHints[tool.name] = tool.annotations; },
	registerCommand() {},
	registerShortcut() {},
	on() {},
	appendEntry() {},
} as any);

// Both libraries emit JSON Schema. Reduce it to what a caller may send: drop descriptions, and write a union of literals as one sorted enum.
const shape = (s: any): any => {
	if (Array.isArray(s)) return s.map(shape);
	if (!s || typeof s !== "object") return s;
	if (s.anyOf?.every((o: any) => "const" in o)) return { type: s.anyOf[0].type, enum: s.anyOf.map((o: any) => o.const).sort() };
	// additionalProperties: Pi refuses unknown fields and MCP ignores them.
	const { properties, required, ...rest } = s;
	for (const k of ["$schema", "description", "additionalProperties"]) delete rest[k];
	const out = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, shape(v)]));
	if (out.enum) out.enum.sort();
	if (out.anyOf) out.anyOf.sort((a: any, b: any) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
	if (properties) Object.assign(out, { properties: Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, shape(v)])), required: [...(required as string[] ?? [])].sort() });
	return out;
};

// Tools only the MCP server exposes. Pi renders its own panel, so it has no todo_panel tool.
const MCP_ONLY = ["todo_panel"];

test("pi and mcp expose the same todo_* tools", () => {
	const mcpTools = Object.keys(captured.zod).filter(n => n.startsWith("todo_")).filter(n => !MCP_ONLY.includes(n)).sort();
	expect(Object.keys(piTools).filter(n => n.startsWith("todo_")).sort()).toEqual(mcpTools);
});

for (const name of Object.keys(piTools)) {
	test(`${name} has the same fields, types and allowed values in mcp (arktype) and pi (typebox)`, () => {
		expect(shape(captured.zod[name]!["~standard"].jsonSchema.input({ target: "draft-2020-12" }))).toEqual(shape(JSON.parse(JSON.stringify(piTools[name]))));
	});
}

test("every tool says whether it is read-only, the same in mcp and pi", () => {
	for (const [name, hint] of Object.entries(captured.hints)) {
		expect(typeof hint?.readOnlyHint, name).toBe("boolean");
		if (!MCP_ONLY.includes(name)) expect(piHints[name]).toEqual(hint);
	}
	expect(Object.keys(captured.hints).filter((n) => captured.hints[n].readOnlyHint).sort()).toEqual(["todo_link", "todo_link_resolve", "todo_panel", "todo_wait"]);
});

test("mcp treats null as not given, and errors name the expected type", async () => {
	const check = (name: string, v: unknown) => captured.zod[name]!["~standard"].validate(v);
	expect(await check("todo_create", { name: "x", description: "", parent: null, blocked_by: null })).toEqual({ value: { name: "x", description: "" } });
	const message = async (name: string, v: unknown) => (await check(name, v)).issues.map((i: any) => i.message).join();
	expect(await message("todo_create", { name: null, description: "" })).toContain("must be a string");
	expect(await message("todo_create", { name: "x", description: "", parent: 5 })).toContain("must be a string");
	expect(await message("todo_wait", { ids: ["a"], timeout_seconds: 0 })).toContain("integer");
});
