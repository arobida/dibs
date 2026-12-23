import { expect, test } from "vite-plus/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LiveTasks } from "../src/core/live.ts";
import { createTask } from "../src/core/tasks.ts";

const tmp = () => join(mkdtempSync(join(tmpdir(), "live-")), "f.todos.jsonl");
const next = (live: LiveTasks, type: string) => new Promise<Event>((r) => live.addEventListener(type, r, { once: true }));

test("a write to the file updates tasks and fires change", async () => {
	const file = tmp(), live = new LiveTasks(file);
	try {
		expect(live.tasks).toEqual([]);
		const changed = next(live, "change");
		await createTask(file, { name: "One" });
		await changed;
		expect(live.tasks.map((t) => t.name)).toEqual(["One"]);
	} finally { live.close(); }
});

test("a bad file fires error, keeps the last tasks, and recovers", () => {
	const file = tmp();
	writeFileSync(file, "");
	const live = new LiveTasks(file), seen: string[] = [];
	for (const type of ["change", "error"]) live.addEventListener(type, () => seen.push(type));
	try {
		const before = live.tasks;
		writeFileSync(file, "{broken\n");
		live.refresh();
		expect(live.tasks).toBe(before);
		expect(live.error).toBeInstanceOf(Error);
		writeFileSync(file, "");
		live.refresh();
		expect(seen).toEqual(["error", "change"]);
		expect(live.error).toBeUndefined();
	} finally { live.close(); }
});

test("close stops following the file", async () => {
	const file = tmp(), live = new LiveTasks(file);
	let changes = 0;
	live.addEventListener("change", () => changes++);
	live.close();
	await createTask(file, { name: "One" });
	await new Promise((r) => setTimeout(r, 400));
	expect(changes).toBe(0);
});
