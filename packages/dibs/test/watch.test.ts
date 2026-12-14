import { expect, test } from "vite-plus/test";
import { existsSync, mkdtempSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { waitFor } from "../src/core/watch.ts";

const tmp = () => join(mkdtempSync(join(tmpdir(), "watch-")), "f.json");

test("resolves immediately when already true", async () => {
	expect(await waitFor(tmp(), () => 1, { timeoutMs: 1000 })).toBe(1);
});

test("resolves after the file is replaced by rename", async () => {
	const f = tmp();
	setTimeout(() => { writeFileSync(f + ".tmp", "x"); renameSync(f + ".tmp", f); }, 50);
	expect(await waitFor(f, () => (existsSync(f) ? "ok" : undefined), { timeoutMs: 3000 })).toBe("ok");
});

test("returns undefined on timeout", async () => {
	expect(await waitFor(tmp(), () => undefined, { timeoutMs: 100 })).toBeUndefined();
});

test("abort resolves undefined", async () => {
	const ac = new AbortController();
	setTimeout(() => ac.abort(), 50);
	expect(await waitFor(tmp(), () => undefined, { timeoutMs: 5000, signal: ac.signal })).toBeUndefined();
});
