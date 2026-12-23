import { mkdirSync, watch } from "node:fs";
import { basename, dirname } from "node:path";

/** Calls onChange (debounced) when `file` is created, changed or replaced by rename; returns a stop function. */
export function watchFile(file: string, onChange: () => void, debounceMs = 200): () => void {
	const dir = dirname(file), name = basename(file);
	mkdirSync(dir, { recursive: true });
	let timer: ReturnType<typeof setTimeout> | undefined;
	// Watch the folder, not the file: saves replace the file by rename.
	const w = watch(dir, (_e, f) => {
		if (f != null && String(f) !== name) return;
		clearTimeout(timer);
		timer = setTimeout(onChange, debounceMs);
	});
	w.on("error", () => w.close());
	return () => { clearTimeout(timer); w.close(); };
}

/** Resolves with check()'s first non-undefined value, re-checking on each change of `file`; undefined on timeout or abort. */
export function waitFor<T>(file: string, check: () => T | undefined | Promise<T | undefined>, opts: { timeoutMs?: number; signal?: AbortSignal }): Promise<T | undefined> {
	const { timeoutMs, signal } = opts;
	return new Promise((resolve, reject) => {
		let done = false, running = false, again = false;
		let stop = () => {}, timer: ReturnType<typeof setTimeout> | undefined;
		const finish = (v?: T, err?: unknown) => {
			if (done) return;
			done = true; stop(); clearTimeout(timer); signal?.removeEventListener("abort", onAbort);
			if (err !== undefined) reject(err); else resolve(v);
		};
		const onAbort = () => finish();
		// Serialized: a change during a running check queues exactly one re-run.
		const run = async () => {
			if (done) return;
			if (running) { again = true; return; }
			running = true;
			try {
				do { again = false; const v = await check(); if (v !== undefined) return finish(v); } while (again && !done);
			} catch (e) { finish(undefined, e ?? new Error("check failed")); }
			finally { running = false; }
		};
		if (signal?.aborted) return finish();
		signal?.addEventListener("abort", onAbort);
		try { stop = watchFile(file, () => void run()); } catch (e) { return finish(undefined, e ?? new Error("watch failed")); }
		// No timeoutMs: wait until a check passes or the signal aborts.
		if (timeoutMs !== undefined) timer = setTimeout(async () => {
			// Last look covers an fs event the watcher missed; wait out any running check first.
			while (running && !done) await new Promise((r) => setTimeout(r, 5));
			if (done) return;
			running = true;
			try { finish(await check()); } catch (e) { finish(undefined, e ?? new Error("check failed")); } finally { running = false; }
		}, timeoutMs);
		void run();
	});
}
