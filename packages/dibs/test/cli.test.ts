import { expect, test } from "vite-plus/test";
import { spawnSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cli = join(import.meta.dirname, "../src/cli/index.ts");
const home = mkdtempSync(join(tmpdir(), "dibs-home-"));
const run = (cwd: string, ...args: string[]) => {
	const p = spawnSync("node", [cli, ...args], { cwd, env: { ...process.env, DIBS_HOME: home, DIBS_SESSION: "cli-test", DIBS_TRUST: "1", DIBS_SCOPE: "project" } });
	return { out: String(p.stdout), err: String(p.stderr), code: p.status };
};

test("create/list/start/edit/complete/export/import round trip", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const id = /task (\S+)/.exec(run(cwd, "create", "Write docs", "--description", "d").out)![1];
	expect(run(cwd, "list").out).toContain(`[ ] ${id} Write docs`);
	expect(run(cwd, "list", "--query", "nomatch").out.trim()).not.toContain(id);
	expect(run(cwd, "start", id).code).toBe(0);
	expect(run(cwd, "list").out).toContain(`[~] ${id}`);
	expect(run(cwd, "edit", id, "--name", "Write more docs").out).toContain("changed name");
	expect(run(cwd, "complete", id, "--result", "ok").out).toContain("Completed");
	expect(run(cwd, "list").out).toContain(`[x] ${id} Write more docs`);
	const json = JSON.parse(run(cwd, "list", "--json").out);
	expect(json.find((t: any) => t.id === id).result).toBe("ok");
	const exported = run(cwd, "export").out;
	expect(exported).toContain("Write more docs");
	const file = join(cwd, "out.txt");
	expect(run(cwd, "export", file).code).toBe(0);
	expect(run(cwd, "export", file).code).toBe(1);
	const other = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	expect(run(other, "import", file).out).toContain("Imported 2");
	expect(run(other, "list").out).toContain("Write more docs");
});

test("wait exits 2 on timeout and 0 when complete", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const id = /task (\S+)/.exec(run(cwd, "create", "Waitee").out)![1];
	const w = run(cwd, "wait", id, "--timeout", "1");
	expect(w.code).toBe(2);
	expect(w.out).toContain(`still open: ${id}`);
	run(cwd, "complete", id, "--result", "fine");
	const d = run(cwd, "wait", id);
	expect(d.code).toBe(0);
	expect(d.out).toContain(`[x] ${id} Waitee — fine`);
});

test("unknown command and missing arg exit 1 on stderr", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const r = run(cwd, "bogus");
	expect(r.code).toBe(1);
	expect(r.err).toContain("Unknown command: bogus. See: dibs --help");
	const missing = run(cwd, "start");
	expect(missing.code).toBe(1);
	expect(missing.err).toContain("dibs start <id>");
	expect(run(cwd, "--help").out).toContain("usage:");
	expect(run(cwd, "doctor", "--help").out).toContain("dibs doctor");
});

test("untrusted dir writes to the temp store, not cwd", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const env: Record<string, string | undefined> = { ...process.env, DIBS_HOME: home, DIBS_SESSION: "untrusted-test" };
	delete env.DIBS_TRUST;
	const p = spawnSync("node", [cli, "create", "Temp task"], { cwd, env });
	expect(p.status).toBe(0);
	expect(readdirSync(cwd)).toEqual([]);
});

test("sync with no adapters enabled", () => {
	const r = run(mkdtempSync(join(tmpdir(), "dibs-cli-")), "sync");
	expect(r.out).toContain("no adapters enabled");
	expect(r.code).toBe(0);
});

test("concurrent creates from separate processes all persist", async () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const env = { ...process.env, DIBS_HOME: home, DIBS_SESSION: "cli-test", DIBS_TRUST: "1", DIBS_SCOPE: "project" };
	const procs = Array.from({ length: 20 }, (_, i) => new Promise<number | null>((r) => spawn("node", [cli, "create", `t${i}`], { cwd, env }).on("close", r)));
	expect(await Promise.all(procs)).toEqual(Array(20).fill(0));
	const names = new Set(JSON.parse(run(cwd, "list", "--json").out).map((t: any) => t.name).filter((n: string) => /^t\d+$/.test(n)));
	expect(names.size).toBe(20);
}, 30000);

test("errors: --json error object, unknown flag hint, export output", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	mkdirSync(join(cwd, ".dibs"));
	run(cwd, "create", "Alpha");
	const nf = run(cwd, "start", "nope", "--json");
	expect(nf.code).toBe(1);
	expect(JSON.parse(nf.out).error).toContain("Task not found: nope");
	const bad = run(cwd, "list", "--bogus");
	expect(bad.code).toBe(1);
	expect(bad.err.trim()).toContain("Unknown flag: --bogus");
	expect(bad.err.trim().endsWith("See: dibs list --help")).toBe(true);
	const j = run(cwd, "export", join(cwd, "o.txt"), "--json");
	expect(JSON.parse(j.out)).toMatchObject({ action: "exported", count: 2, skipped: [] });
	expect(run(cwd, "export", join(cwd, "o2.txt")).out).toContain("Exported 2 tasks to");
});

test("prime prints workflow context and ready tasks, wraps for hooks, and is silent when untrusted", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const id = /task (\S+)/.exec(run(cwd, "create", "Prime me").out)![1];
	const text = run(cwd, "prime").out;
	expect(text).toContain("never type or edit a dibs:// URL");
	expect(text).toContain("Ready tasks:");
	expect(text).toContain(`${id} Prime me`);
	const hook = JSON.parse(run(cwd, "prime", "--hook-json").out);
	expect(hook.hookSpecificOutput.hookEventName).toBe("SessionStart");
	expect(hook.hookSpecificOutput.additionalContext).toContain(id);
	const bare = mkdtempSync(join(tmpdir(), "dibs-bare-"));
	const p = spawnSync("node", [cli, "prime", "--hook-json"], { cwd: bare, env: { ...process.env, DIBS_HOME: home, DIBS_TRUST: "" } });
	expect(p.status).toBe(0);
	expect(String(p.stdout)).toBe("");
});
