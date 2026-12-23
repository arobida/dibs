import { expect, test } from "vite-plus/test";
import { taskCalls } from "../../../plugins/opencode/plugin/calls.ts";

const call = (tool: string, input?: unknown, status = "completed") => ({ tool, status, ...(input ? { input } : {}) });

// Shapes recorded from opencode 2.6.7 session.tool.success events.
test("collects every task worked on in one Code Mode script", () => {
	expect(taskCalls({ toolCalls: [call("dibs.todo_status", { id: "p-1", status: "started" }), call("dibs.todo_status", { id: "p-1", status: "completed" }), call("dibs.todo_edit", { id: "p-2", name: "x" })], truncated: false })).toEqual({ ids: ["p-1", "p-1", "p-2"] });
});

test("reading, creating or a failed call does not count as working on a task", () => {
	expect(taskCalls({ toolCalls: [call("dibs.todo_list"), call("dibs.todo_create", { name: "x", parent: "p-1" }), call("dibs.todo_status", { id: "p-3" }, "error")] })).toEqual({ ids: [] });
});

test("ignores tool events without dibs calls", () => {
	for (const metadata of [undefined, {}, { exit: 0 }, { toolCalls: [call("search", { query: "todo_status" }), null] }]) expect(taskCalls(metadata)).toBeNull();
});
