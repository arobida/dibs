import { randomUUID } from "node:crypto";
import { readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

// Prompt on the terminal; resolves undefined on Ctrl-C or closed input.
export async function ask(question: string): Promise<string | undefined> {
	const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.env.NO_COLOR || process.env.TERM === "dumb" ? false : undefined });
	try {
		return await new Promise<string | undefined>((resolve) => {
			rl.once("close", () => resolve(undefined)); rl.once("SIGINT", () => resolve(undefined));
			rl.question(question, resolve);
		});
	} finally { rl.close(); }
}

export const home = (path: string) => path === "~" ? homedir() : path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;

export function isAlive(pid: number): boolean {
	try { process.kill(pid, 0); return true; }
	catch (error: any) { return error.code !== "ESRCH"; }
}

// Stale: the holder pid is dead, or the lock is empty/malformed (maybe mid-write) and 5s old.
function readLock(lock: string): { seen: string; pid?: number; stale: boolean } {
	const seen = readFileSync(lock, "utf8");
	const pid = /^(\d+):./.test(seen) ? Number(seen.split(":")[0]) : undefined;
	return { seen, pid, stale: pid === undefined ? Date.now() - statSync(lock).mtimeMs > 5_000 : !isAlive(pid) };
}
export function isStaleLock(lock: string): boolean {
	try { return readLock(lock).stale; } catch { return false; }
}

// One acquire attempt: true = got it, false = retry now (stale lock cleared), number|undefined = held (by that pid), wait.
function tryAcquire(lock: string, mine: string): boolean | { pid?: number } {
	try { writeFileSync(lock, mine, { flag: "wx" }); return true; }
	catch (error: any) {
		if (error.code !== "EEXIST") throw error;
		let pid: number | undefined;
		try {
			const held = readLock(lock), seen = held.seen;
			pid = held.pid;
			if (held.stale) {
				// shortcut: a takeover holder dying between its read and unlink, plus a stale takeover, is not covered; use OS file locks if that shows up.
				const takeover = `${lock}.takeover`;
				try {
					writeFileSync(takeover, mine, { flag: "wx" });
					try { if (readFileSync(lock, "utf8") === seen) unlinkSync(lock); } catch {}
					finally { try { unlinkSync(takeover); } catch {} }
					return false;
				} catch (e: any) {
					if (e.code !== "EEXIST") throw e;
					if (Date.now() - statSync(takeover).mtimeMs > 5_000) { try { unlinkSync(takeover); } catch {} return false; }
				}
			}
		} catch {}
		return { pid };
	}
}
const locked = (lock: string, pid?: number) => Object.assign(new Error(`Task file is locked: ${lock} (held by pid ${pid ?? "unknown"}). If that pid is not a dibs process, delete the file.`), { code: "ELOCKED", lock });
const release = (lock: string, mine: string) => { try { if (readFileSync(lock, "utf8") === mine) unlinkSync(lock); } catch {} };

// A lock holds "<pid>:<token>"; it is stale when that pid is dead. tries * 25ms is the wait limit (~11s).
export async function withLock<T>(file: string, fn: () => T | Promise<T>, tries = 440): Promise<T> {
	const lock = `${file}.lock`, mine = `${process.pid}:${randomUUID()}`;
	for (let i = 0; ; i++) {
		const got = tryAcquire(lock, mine);
		if (got === true) break;
		if (got === false) continue;
		if (i >= tries) throw locked(lock, got.pid);
		await new Promise((r) => setTimeout(r, 25));
	}
	try { return await fn(); }
	finally { release(lock, mine); }
}

// Blocking twin of withLock for synchronous callers.
export function withLockSync<T>(file: string, fn: () => T, tries = 440): T {
	const lock = `${file}.lock`, mine = `${process.pid}:${randomUUID()}`;
	for (let i = 0; ; i++) {
		const got = tryAcquire(lock, mine);
		if (got === true) break;
		if (got === false) continue;
		if (i >= tries) throw locked(lock, got.pid);
		Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
	}
	try { return fn(); }
	finally { release(lock, mine); }
}

// check validates each record and gives it its type; it throws on a bad record.
export function readJsonl<T>(path: string, check: (record: Record<string, unknown>) => T): T[] {
	let data: string;
	try { data = readFileSync(path, "utf8"); }
	catch (error: any) { if (error.code === "ENOENT") return []; throw new Error(`Cannot read ${path}: ${error.message}`); }
	const lines = data.split("\n").filter((line) => line.trim());
	return lines.flatMap((line, index) => {
		let record: any;
		try { record = JSON.parse(line); } catch {
			// A crash mid-append leaves an unterminated last line; drop it rather than refuse the whole file.
			if (index === lines.length - 1 && !data.endsWith("\n")) return [];
			throw new Error(`Invalid JSON on line ${index + 1} of ${path}`);
		}
		if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error(`Invalid record on line ${index + 1} of ${path}`);
		try { return [check(record)]; } catch (error: any) { throw new Error(`Invalid record on line ${index + 1} of ${path}: ${error.message}`); }
	});
}
