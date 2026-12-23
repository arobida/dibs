import { readTasks } from "./tasks.ts";
import type { Task } from "./todo.ts";
import { watchFile } from "./watch.ts";

/**
 * A read-only, in-memory view of one todos file that follows writes from any process.
 * Fires "change" after each successful read and "error" (the cause in `detail`) when a read fails; `tasks` then keeps its last good value.
 * Watchers can miss events, so long-lived callers should also call refresh() now and then.
 */
export class LiveTasks extends EventTarget {
	readonly file: string;
	tasks: Task[];
	/** Why the last read failed; undefined while `tasks` is current. */
	error: unknown;
	#stop = (): void => {};

	/** Throws if the file cannot be read. */
	constructor(file: string) {
		super();
		this.file = file;
		this.tasks = readTasks(file);
		// Without a watcher (read-only folder, no watch handles left) refresh() still works.
		try { this.#stop = watchFile(file, () => this.refresh()); } catch {}
	}
	refresh(): void {
		try { this.tasks = readTasks(this.file); this.error = undefined; }
		catch (error) { this.error = error; this.dispatchEvent(new CustomEvent("error", { detail: error })); return; }
		this.dispatchEvent(new CustomEvent("change"));
	}
	close(): void { this.#stop(); }
}
