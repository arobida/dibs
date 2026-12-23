/** The dibs task calls in a finished opencode tool event, or null if it made none. `ids` are the tasks it started, completed or edited, as the agent gave them (maybe a prefix). */
// opencode runs MCP tools through Code Mode: one event lists every call as metadata.toolCalls [{ tool: "dibs.todo_status", status, input }].
// shortcut: a server with `codemode: false` sends no toolCalls, so its tasks stay out of the Current view; read session.tool.input.started if users turn it off.
export function taskCalls(metadata: Record<string, unknown> | undefined): { ids: string[] } | null {
	const calls = (Array.isArray(metadata?.toolCalls) ? metadata.toolCalls : []).filter((c) => typeof c?.tool === "string" && c.tool.startsWith("dibs.todo_"));
	if (!calls.length) return null;
	return { ids: calls.filter((c) => c.status === "completed" && /\.todo_(edit|status)$/.test(c.tool) && typeof c.input?.id === "string").map((c) => c.input.id) };
}
