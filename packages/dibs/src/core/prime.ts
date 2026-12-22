import type { Ctx } from "./ctx.ts";
import { taskLine } from "./format.ts";
import { openStore } from "./store.ts";
import { readyTasks } from "./tasks.ts";

const max = 10;

// Session context for agents. Never throws: untrusted folders and broken stores yield "".
export function prime(ctx: Ctx, global?: boolean): string {
	try {
		if (!ctx.trusted()) return "";
		const ready = readyTasks(openStore(ctx, { global }).file, { query: [] });
		const lines = ready.slice(0, max).map(taskLine);
		if (ready.length > max) lines.push(`... ${ready.length - max} more: dibs ready`);
		return ["dibs tracks this project's tasks. Claim before working (dibs start <id>), finish with dibs complete <id> --result <r>.",
			"Read a dibs:// link with todo_link_resolve or dibs resolve <url>. To write one, use todo_link_add or paste the output of dibs link <id>; never type or edit a dibs:// URL.", ready.length ? "Ready tasks:" : "No ready tasks.", ...lines].join("\n");
	} catch { return ""; }
}

export const primeHookJson = (text: string): string =>
	JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } });
