import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, test } from "vite-plus/test";

const script = resolve("../../scripts/release.ts");
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function fixture(version = "1.0.0") {
	const dir = mkdtempSync(join(tmpdir(), "dibs-release-"));
	dirs.push(dir);
	const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });
	git("init", "-q");
	git("config", "user.email", "test@example.com");
	git("config", "user.name", "Test");
	git("config", "commit.gpgsign", "false");
	git("config", "tag.gpgsign", "false");
	git("config", "core.fsmonitor", "false");
	for (const d of ["packages/dibs", "plugins/pi", "plugins/opencode"]) {
		mkdirSync(join(dir, d), { recursive: true });
		writeFileSync(join(dir, d, "package.json"), JSON.stringify({ name: `@test/${d.replaceAll("/", "-")}`, version }));
	}
	writeFileSync(join(dir, "packages/dibs/jsr.json"), JSON.stringify({ name: "@test/package", version }));
	mkdirSync(join(dir, "plugins/claude-code/.claude-plugin"), { recursive: true });
	writeFileSync(join(dir, "plugins/claude-code/.claude-plugin/plugin.json"), JSON.stringify({ name: "dibs", version }));
	mkdirSync(join(dir, "plugins/codex"), { recursive: true });
	writeFileSync(join(dir, "plugins/codex/plugin.json"), JSON.stringify({ name: "dibs", version }));
	mkdirSync(join(dir, ".claude-plugin"), { recursive: true });
	writeFileSync(join(dir, ".claude-plugin/marketplace.json"), JSON.stringify({ name: "dibs", plugins: [{ name: "dibs", version }] }));
	writeFileSync(join(dir, "CHANGELOG.md"), `# Changelog\n\n## ${version}\n\n- Initial release\n`);
	git("add", ".");
	git("commit", "-qm", "test");
	return { dir, git, run: (...args: string[]) => spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: "utf8" }) };
}

test("release rejects packages out of lockstep", () => {
	const { dir, git, run } = fixture();
	writeFileSync(join(dir, "plugins/pi/package.json"), JSON.stringify({ name: "pi", version: "0.9.0" }));
	git("commit", "-qam", "drift");
	expect(run().stderr).toContain("does not match 1.0.0");
});

test("release rejects marketplace plugin manifest out of lockstep", () => {
	const { dir, git, run } = fixture();
	writeFileSync(join(dir, ".claude-plugin/marketplace.json"), JSON.stringify({ name: "dibs", plugins: [{ name: "dibs", version: "0.1.0" }] }));
	git("commit", "-qam", "drift");
	expect(run().stderr).toContain("does not match 1.0.0");
});

test("release rejects a dirty tree before publishing", () => {
	const { dir, run } = fixture();
	writeFileSync(join(dir, "extra"), "uncommitted");
	expect(run().stderr).toContain("commit or stash your changes first");
});

test("release rejects a tag that points to another commit", () => {
	const { git, run } = fixture();
	git("tag", "v1.0.0");
	git("commit", "--allow-empty", "-qm", "new commit");
	expect(run().stderr).toContain("does not point to HEAD");
});

test("release rejects a tag not pushed to origin", () => {
	const { git, run } = fixture();
	const remote = mkdtempSync(join(tmpdir(), "dibs-remote-"));
	dirs.push(remote);
	execFileSync("git", ["init", "--bare", "-q", remote]);
	git("remote", "add", "origin", remote);
	git("tag", "v1.0.0");
	expect(run().stderr).toContain("is not pushed to origin");
});

test("release rejects a stable version missing from CHANGELOG.md", () => {
	const { dir, git, run } = fixture();
	writeFileSync(join(dir, "CHANGELOG.md"), "# Changelog\n\n## 0.9.0\n\n- Old\n");
	git("commit", "-qam", "stale changelog");
	expect(run().stderr).toContain("CHANGELOG.md does not contain a section for 1.0.0");
});

test("release allows a dev prerelease without a CHANGELOG.md section", () => {
	const { dir, git, run } = fixture("1.0.1-dev.0");
	writeFileSync(join(dir, "CHANGELOG.md"), "# Changelog\n\n## 1.0.0\n\n- Stable\n");
	git("commit", "-qam", "no dev changelog entry");
	expect(run().stderr).toContain("v1.0.1-dev.0 does not point to HEAD");
});

test("release dry-run plans publishes when the tag matches HEAD on origin", () => {
	const { git, run } = fixture("1.0.1-dev.0");
	const remote = mkdtempSync(join(tmpdir(), "dibs-remote-"));
	dirs.push(remote);
	execFileSync("git", ["init", "--bare", "-q", remote]);
	git("remote", "add", "origin", remote);
	git("tag", "v1.0.1-dev.0");
	git("push", "-q", "origin", "HEAD", "refs/tags/v1.0.1-dev.0");
	const result = run("--dry-run");
	expect(result.status).toBe(0);
	expect(result.stdout).toContain("release dry-run: v1.0.1-dev.0");
	expect(result.stdout).toContain("npm dist-tag dev");
	expect(result.stdout).toMatch(/would publish --tag dev|already live/);
});

test("release rejects a stable tag that is not on origin/main", () => {
	const { git, run } = fixture("1.0.0");
	const remote = mkdtempSync(join(tmpdir(), "dibs-remote-"));
	dirs.push(remote);
	execFileSync("git", ["init", "--bare", "-q", remote]);
	git("remote", "add", "origin", remote);
	git("branch", "-M", "main");
	git("push", "-q", "origin", "main");
	git("checkout", "-qb", "feature");
	git("commit", "--allow-empty", "-qm", "feature only");
	git("tag", "v1.0.0");
	git("push", "-q", "origin", "HEAD", "refs/tags/v1.0.0");
	expect(run().stderr).toContain("must be reachable from origin/main");
});
