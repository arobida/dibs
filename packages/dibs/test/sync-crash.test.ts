import { expect, test } from "vite-plus/test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Adapter, sync } from "../src/core/adapters/sync.ts";
import { createTask, editTask, listTasks } from "../src/core/tasks.ts";

// A remote app kept in a JSON file, so it outlives a killed sync. Like Things, create returns the item an earlier create left for the same task.
// Self-contained: the killed process gets its source text.
const remoteApp = (fs: Pick<typeof import("node:fs"), "existsSync" | "readFileSync" | "writeFileSync">, file: string, onCreate: (n: number) => void): Adapter => {
	const load = (): any[] => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
	return { name: "fake", list: async () => load().map((t) => ({ ...t, key: undefined })), update: async (id, patch) => { fs.writeFileSync(file, JSON.stringify(load().map((t) => t.id === id ? { ...t, ...patch } : t))); },
		create: async (t) => {
			const all = load(), found = all.find((r) => r.key === t.id);
			if (found) return found.id;
			const id = "r" + all.length;
			fs.writeFileSync(file, JSON.stringify([...all, { ...t, id, key: t.id }]));
			onCreate(all.length + 1);
			return id;
		} };
};
const setup = () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-crash-")), file = join(dir, "t.jsonl"), remoteFile = join(dir, "remote.json"), links = join(dir, "sync", "fake.jsonl");
	const adapter: Adapter = remoteApp({ existsSync, readFileSync, writeFileSync }, remoteFile, () => {});
	const killedSync = (nth: number) => {
		const code = `import * as fs from "node:fs"; import { sync } from ${JSON.stringify(join(import.meta.dirname, "../src/core/adapters/sync.ts"))};
			await sync(${JSON.stringify(file)}, ${JSON.stringify(dir)}, (${remoteApp.toString()})(fs, ${JSON.stringify(remoteFile)}, (n) => { if (n === ${nth}) process.kill(process.pid, "SIGKILL"); }), "u");`;
		const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
		expect(r.signal, r.stderr).toBe("SIGKILL");
	};
	const readLinks = () => readFileSync(links, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
	return { dir, file, remoteFile, links, adapter, killedSync, readLinks, remote: () => adapter.list() };
};

test("sync: a kill right after a remote create duplicates nothing, and later local edits win", async () => {
	const { dir, file, adapter, killedSync, readLinks, remote } = setup();
	try {
		for (const name of ["a", "b", "c"]) await createTask(file, { name, human: "u" });
		killedSync(2);
		expect(await remote()).toHaveLength(2);
		expect(readLinks()).toHaveLength(1); // saved as it was made, not at the end
		await editTask(file, listTasks(file).find((t) => t.name === "b")!.id, { name: "b edited" });
		await sync(file, dir, adapter, "u");
		await sync(file, dir, adapter, "u");
		expect(listTasks(file).map((t) => t.name).sort()).toEqual(["a", "b edited", "c"]);
		expect((await remote()).map((t) => t.name).sort()).toEqual(["a", "b edited", "c"]);
	} finally { rmSync(dir, { recursive: true, force: true }); }
});

test("sync: a pull killed before or after its task was saved is finished once", async () => {
	const { dir, file, remoteFile, links, adapter, readLinks, remote } = setup();
	try {
		writeFileSync(file, "");
		writeFileSync(remoteFile, JSON.stringify([{ id: "r0", name: "pulled", completed: false, started_at: null }]));
		await sync(file, dir, adapter, "u");
		const [link] = readLinks();
		expect(link.pending).toBeUndefined();
		// The states a kill leaves on disk: the pending link with the task saved, then without it.
		for (const saved of [true, false]) {
			writeFileSync(links, JSON.stringify({ ...link, pending: true }) + "\n");
			if (!saved) writeFileSync(file, "");
			await sync(file, dir, adapter, "u");
			expect(listTasks(file).map((t) => t.name)).toEqual(["pulled"]);
			expect(await remote()).toHaveLength(1);
			expect(readLinks()).toMatchObject([{ local: listTasks(file)[0].id, remote: "r0" }]);
			expect(readLinks()[0].pending).toBeUndefined();
		}
	} finally { rmSync(dir, { recursive: true, force: true }); }
});
