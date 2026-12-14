import { expect, test } from "vite-plus/test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cli = join(import.meta.dirname, "../src/cli/index.ts");
const home = mkdtempSync(join(tmpdir(), "dibs-agent-home-"));
const run = (cwd: string, ...args: string[]) => {
	const p = spawnSync("node", [cli, ...args], { cwd, env: { ...process.env, DIBS_HOME: home, DIBS_SESSION: "cli-agent", DIBS_TRUST: "1", DIBS_SCOPE: "project" }, input: args.includes("--stdin") ? undefined : undefined });
	return { out: String(p.stdout), err: String(p.stderr), code: p.status };
};
const runIn = (cwd: string, opts: { input?: string }, ...args: string[]) => {
	const p = spawnSync("node", [cli, ...args], { cwd, env: { ...process.env, DIBS_HOME: home, DIBS_SESSION: "cli-agent", DIBS_TRUST: "1", DIBS_SCOPE: "project" }, input: opts.input });
	return { out: String(p.stdout), err: String(p.stderr), code: p.status };
};

test("per-command help shows Examples; unknown command stays short", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const createHelp = run(cwd, "create", "--help");
	expect(createHelp.code).toBe(0);
	expect(createHelp.out).toContain("Examples:");
	expect(createHelp.out).toContain("dibs create");
	expect(createHelp.out).not.toContain("dibs doctor");
	const root = run(cwd, "--help");
	expect(root.out).toContain("Commands:");
	expect(root.out).not.toContain("Examples:");
	const bogus = run(cwd, "bogus");
	expect(bogus.code).toBe(1);
	expect(bogus.err).toContain("Unknown command: bogus. See: dibs --help");
	expect(bogus.err).not.toContain("--blocked-by");
});

test("create --name and --json; missing args include examples", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const created = run(cwd, "create", "--name", "Write docs", "--description", "d", "--json");
	expect(created.code).toBe(0);
	const body = JSON.parse(created.out);
	expect(body).toMatchObject({ action: "created", name: "Write docs", description: "d" });
	expect(body.id).toMatch(/\w+-\w+/);
	const missing = run(cwd, "start");
	expect(missing.code).toBe(1);
	expect(missing.err).toContain("dibs start <id>");
	expect(missing.err).toContain("dibs ready --json");
	expect(run(cwd, "create").err).toContain("dibs create --name");
});

test("idempotent start/complete and create --idempotency-key", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const a = JSON.parse(run(cwd, "create", "--name", "A", "--idempotency-key", "build-42", "--json").out);
	const b = JSON.parse(run(cwd, "create", "--name", "A again", "--idempotency-key", "build-42", "--json").out);
	expect(b.id).toBe(a.id);
	expect(b.noop).toBe(true);
	const first = run(cwd, "start", "--id", a.id, "--json");
	expect(JSON.parse(first.out).noop).not.toBe(true);
	const startedAt = JSON.parse(run(cwd, "list", "--json").out).find((t: any) => t.id === a.id).started_at;
	const again = JSON.parse(run(cwd, "start", a.id, "--json").out);
	expect(again.noop).toBe(true);
	expect(again.action).toBe("started");
	expect(JSON.parse(run(cwd, "list", "--json").out).find((t: any) => t.id === a.id).started_at).toBe(startedAt);
	run(cwd, "complete", a.id, "--result", "first");
	const noop = JSON.parse(run(cwd, "complete", a.id, "--result", "second", "--json").out);
	expect(noop.noop).toBe(true);
	expect(noop.result).toBe("first");
	const forced = JSON.parse(run(cwd, "complete", a.id, "--result", "second", "--force", "--json").out);
	expect(forced.result).toBe("second");
	expect(forced.noop).not.toBe(true);
});

test("import --stdin and export EEXIST guidance", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	run(cwd, "create", "--name", "Pipe me");
	const exported = run(cwd, "export").out;
	const other = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const imported = runIn(other, { input: exported }, "import", "--stdin");
	expect(imported.code).toBe(0);
	expect(imported.out).toContain("Imported");
	expect(run(other, "list").out).toContain("Pipe me");
	const file = join(cwd, "out.txt");
	expect(run(cwd, "export", file).code).toBe(0);
	const again = run(cwd, "export", file);
	expect(again.code).toBe(1);
	expect(again.err).toContain("already exists; export refuses to overwrite");
	expect(again.err).toContain("dibs export");
});

test("migrate allowlist, dry-run, and --yes; scope dry-run", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	mkdirSync(join(cwd, ".dibs"));
	writeFileSync(join(cwd, ".dibs", "config.json"), JSON.stringify({ id: "proj1" }));
	run(cwd, "create", "--name", "Stay");
	const bad = run(cwd, "migrate", "foo", "--yes");
	expect(bad.code).toBe(1);
	expect(bad.err).toContain("migrate target must be .dibs or .agents/dibs");
	const preview = run(cwd, "migrate", ".agents/dibs", "--dry-run");
	expect(preview.code).toBe(0);
	expect(preview.out).toContain("Would move");
	expect(existsSync(join(cwd, ".dibs"))).toBe(true);
	expect(existsSync(join(cwd, ".agents", "dibs"))).toBe(false);
	const refused = run(cwd, "migrate", ".agents/dibs");
	expect(refused.code).toBe(1);
	expect(refused.err).toContain("--yes");
	expect(run(cwd, "migrate", ".agents/dibs", "--yes").code).toBe(0);
	expect(existsSync(join(cwd, ".agents", "dibs"))).toBe(true);
	const scopePreview = run(cwd, "scope", "global", "--dry-run");
	expect(scopePreview.code).toBe(0);
	expect(scopePreview.out).toContain("Would set scope");
	expect(run(cwd, "scope", "global").code).toBe(1);
});

test("setup requires --yes; task alias and wait json include elapsed_seconds", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const setup = run(cwd, "setup", "cursor");
	expect(setup.code).toBe(1);
	expect(setup.err).toContain("--yes");
	const dry = run(cwd, "setup", "cursor", "--dry-run");
	expect(dry.code).toBe(0);
	expect(dry.out).toContain("Would configure agent cursor");
	const id = JSON.parse(run(cwd, "task", "create", "--name", "Waiter", "--json").out).id;
	const w = run(cwd, "task", "wait", "--id", id, "--timeout", "1", "--json");
	expect(w.code).toBe(2);
	const body = JSON.parse(w.out);
	expect(body.open).toContain(id);
	expect(typeof body.elapsed_seconds).toBe("number");
});

test("unknown flag for command is rejected", () => {
	const cwd = mkdtempSync(join(tmpdir(), "dibs-cli-"));
	const r = run(cwd, "wait", "x", "--description", "nope");
	expect(r.code).toBe(1);
	expect(r.err).toMatch(/Unknown flag for wait: --description/);
});
