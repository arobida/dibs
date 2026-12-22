import { expect, test } from "vite-plus/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { completeTask, createTask } from "../src/core/tasks.ts";

test("completeTask reports tasks it unblocked: blockers and parent fan-in", async () => {
	const file = join(mkdtempSync(join(tmpdir(), "dibs-unblock-")), "t.todos.jsonl");
	const a = (await createTask(file, { name: "a" })).task.id;
	const b = (await createTask(file, { name: "b" })).task.id;
	const both = (await createTask(file, { name: "needs a+b", blockedBy: [a, b] })).task.id;
	const onlyA = (await createTask(file, { name: "needs a", blockedBy: [a] })).task.id;
	const parent = (await createTask(file, { name: "parent" })).task.id;
	const c1 = (await createTask(file, { name: "c1", parent })).task.id;
	const c2 = (await createTask(file, { name: "c2", parent })).task.id;

	expect((await completeTask(file, a)).unblocked!.map((t) => t.id)).toEqual([onlyA]);
	expect((await completeTask(file, b)).unblocked!.map((t) => t.id)).toEqual([both]);
	expect((await completeTask(file, c1)).unblocked).toEqual([]);
	expect((await completeTask(file, c2)).unblocked!.map((t) => t.id)).toEqual([parent]);
	expect((await completeTask(file, c2)).unblocked).toBeUndefined(); // noop: no second push
});
