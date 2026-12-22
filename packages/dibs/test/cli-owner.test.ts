import { expect, test } from "vite-plus/test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Runs src, not lib, so the test does not need a build (doctor.test.ts does the same).
const cli = join(import.meta.dirname, "../src/cli/index.ts");
const home = mkdtempSync(join(tmpdir(), "dibs-owner-home-"));
const cwd = mkdtempSync(join(tmpdir(), "dibs-owner-"));
mkdirSync(join(cwd, ".dibs"));
const inherited = ["DIBS_SESSION", "CODEX_THREAD_ID", "CLAUDE_CODE_SESSION_ID", "CLAUDECODE", "AI_AGENT", "PI_CODING_AGENT", "DIBS_AGENT"];
const run = (env: Record<string, string>, ...args: string[]) => {
	const e: Record<string, string | undefined> = { ...process.env, DIBS_HOME: home, DIBS_TRUST: "1", DIBS_SCOPE: "project", DIBS_AGENT: "codex", ...env };
	for (const k of inherited) if (!(k in env) && k !== "DIBS_AGENT") delete e[k];
	const p = spawnSync("node", [cli, ...args], { cwd, env: e as Record<string, string>, encoding: "utf8" });
	return { out: p.stdout, err: p.stderr, code: p.status };
};
const idOf = (name: string) => JSON.parse(run({}, "list", "--json").out).find((t: any) => t.name === name).id;

test("two CODEX_THREAD_ID values cannot start the same task", () => {
	run({ CODEX_THREAD_ID: "thread-a" }, "create", "Codex owner");
	const id = idOf("Codex owner");
	expect(run({ CODEX_THREAD_ID: "thread-a" }, "start", id).code).toBe(0);
	const other = run({ CODEX_THREAD_ID: "thread-b" }, "start", id);
	expect(other.code).toBe(1);
	expect(other.err).toContain("claimed by cli:thread-a");
});

test("two CLAUDE_CODE_SESSION_ID values cannot start the same task", () => {
	run({ CLAUDE_CODE_SESSION_ID: "claude-a" }, "create", "Claude owner");
	const id = idOf("Claude owner");
	expect(run({ CLAUDE_CODE_SESSION_ID: "claude-a" }, "start", id).code).toBe(0);
	const other = run({ CLAUDE_CODE_SESSION_ID: "claude-b" }, "start", id);
	expect(other.code).toBe(1);
	expect(other.err).toContain("claimed by cli:claude-a");
});

test("the same id starts a task and completes it in separate processes", () => {
	run({ CODEX_THREAD_ID: "thread-c" }, "create", "Same owner");
	const id = idOf("Same owner");
	expect(run({ CODEX_THREAD_ID: "thread-c" }, "start", id).code).toBe(0);
	expect(run({ CODEX_THREAD_ID: "thread-c" }, "complete", id).code).toBe(0);
});

test("DIBS_SESSION wins over both agent ids", () => {
	run({ DIBS_SESSION: "shared", CODEX_THREAD_ID: "thread-d", CLAUDE_CODE_SESSION_ID: "claude-d" }, "create", "Precedence");
	const id = idOf("Precedence");
	expect(run({ DIBS_SESSION: "shared", CODEX_THREAD_ID: "thread-e" }, "start", id).code).toBe(0);
	expect(run({ DIBS_SESSION: "shared", CLAUDE_CODE_SESSION_ID: "claude-f" }, "complete", id).code).toBe(0);
	expect(JSON.parse(run({ DIBS_SESSION: "shared" }, "doctor", "--json").out).identity.owner).toBe("cli:shared");
});

test("empty values fall through to the next source", () => {
	const doc = JSON.parse(run({ DIBS_SESSION: "", CODEX_THREAD_ID: "", CLAUDE_CODE_SESSION_ID: "claude-g" }, "doctor", "--json").out);
	expect(doc.identity).toEqual({ creator: "codex", owner: "cli:claude-g", source: "CLAUDE_CODE_SESSION_ID" });
	const none = JSON.parse(run({ DIBS_SESSION: "", CODEX_THREAD_ID: "", CLAUDE_CODE_SESSION_ID: "" }, "doctor", "--json").out);
	expect(none.identity).toEqual({ creator: "codex", owner: "cli:codex", source: "shared fallback" });
});

test("doctor reports the owner and source, and warns only for the fallback", () => {
	const warnings = (r: any) => r.checks.filter((c: any) => c.name === "identity");
	const fromCodex = JSON.parse(run({ CODEX_THREAD_ID: "thread-h" }, "doctor", "--json").out);
	expect(fromCodex.identity).toEqual({ creator: "codex", owner: "cli:thread-h", source: "CODEX_THREAD_ID" });
	expect(warnings(fromCodex)).toEqual([]);
	const fallback = JSON.parse(run({}, "doctor", "--json").out);
	expect(fallback.identity.source).toBe("shared fallback");
	expect(warnings(fallback)).toEqual([expect.objectContaining({ status: "warn" })]);
	expect(run({ CODEX_THREAD_ID: "thread-h" }, "doctor").out).toContain("owner cli:thread-h (CODEX_THREAD_ID)");
});
