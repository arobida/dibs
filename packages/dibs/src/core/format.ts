import type { TaskResult } from "./tasks.ts";
import type { Task } from "./todo.ts";

/** Turns a task action's result into the reply text (or, with asJson, its JSON object). Agents and panels parse this prose, so wording is a contract. */
export function formatResult({ action, task, noop, forced, changed, claimed, unblocked }: TaskResult, asJson: boolean): string {
	const reply = (prose: string, data: Record<string, unknown>) => asJson ? JSON.stringify(data) : prose;
	// Echo the fields a model may have meant to set, so an omission shows up in the reply.
	const what = `task ${task.id} "${task.name}"`, blockers = task.blocked_by?.length ? `; blocked by ${task.blocked_by.join(", ")}` : "";
	const desc = task.description ? `; description: "${task.description}"` : "; no description";
	if (action === "created") return reply(`${noop ? "Already created" : "Created"} ${what}${desc}${task.parent ? `; parent ${task.parent}` : ""}${blockers}`, { action: "created", id: task.id, name: task.name, description: task.description ?? null, parent: task.parent ?? null, blocked_by: task.blocked_by ?? [], ...(task.idempotency_key ? { idempotency_key: task.idempotency_key } : {}), ...(noop ? { noop: true } : {}) });
	if (action === "started") return reply(`${noop ? "Already started" : "Started"} ${what}${claimed ? "; claimed by this session" : ""}${forced ? " (forced)" : ""}`, { action: "started", id: task.id, name: task.name, status: "started", noop, claimed_by: task.claimed_by ?? null, ...(forced ? { forced: true } : {}) });
	if (action === "released") return reply(noop ? `No claim on ${what}; nothing to release` : `Released ${what}`, { action: "released", id: task.id, name: task.name, noop });
	// Last in the reply: panels read the first `task <id> "` as the completed one.
	const freed = unblocked?.length ? `; unblocked ${unblocked.map((t) => `${t.id} "${t.name}"`).join(", ")}` : "";
	if (action === "completed") return noop
		? reply(`Already completed ${what}; result unchanged`, { action: "completed", id: task.id, name: task.name, result: task.result ?? null, noop: true })
		: reply(`Completed ${what}; ${task.result ? `result: ${task.result}` : "no result"}${freed}`, { action: "completed", id: task.id, name: task.name, result: task.result ?? null, ...(freed ? { unblocked: unblocked!.map((t) => t.id) } : {}) });
	return reply(`${changed!.length ? `Updated ${what}; changed ${changed!.join(", ")}` : `No change to ${what}; values already set`}${desc}${blockers}`, { action: "edited", id: task.id, name: task.name, changed, description: task.description ?? null, blocked_by: task.blocked_by ?? [], human: task.human ?? null, noop });
}

/** One list/ready line: state marker, id, name, optional @human. */
export const taskLine = (t: Task): string => `[${t.completed ? "x" : t.started_at ? "~" : " "}] ${t.id} ${t.name}${t.human ? ` @${t.human}` : ""}`;
