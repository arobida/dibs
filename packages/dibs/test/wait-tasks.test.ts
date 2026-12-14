import { expect, test } from "vite-plus/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFile, waitTasks } from "../src/core/tasks.ts";

test("waitTasks resolves when a task completes mid-wait, and reports open ids on timeout", async () => {
	const file = join(mkdtempSync(join(tmpdir(), "dibs-wait-")), "t.todos.jsonl");
	const id = /task (\S+)/.exec(await runFile(file, ["create", "a", "--claim", "x"]))![1];
	await expect(waitTasks(file, [], { timeoutMs: 100 })).rejects.toThrow();
	await expect(waitTasks(file, ["nope"], { timeoutMs: 100 })).rejects.toThrow(/not found/);
	expect(await waitTasks(file, [id], { timeoutMs: 300 })).toMatchObject({ done: [], open: [id], elapsed_seconds: expect.any(Number) });
	setTimeout(() => void runFile(file, ["complete", id, "--result", "ok", "--claim", "x"]), 200);
	const r = await waitTasks(file, [id], { timeoutMs: 5000 });
	expect(r.open).toEqual([]);
	expect(r.done[0]).toMatchObject({ id, completed: true });
	expect(typeof r.elapsed_seconds).toBe("number");
});
