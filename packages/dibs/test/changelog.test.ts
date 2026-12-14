import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, test } from "vite-plus/test";
import {
	collectChangesSince,
	filterReleaseCommits,
	hasChangelogVersion,
	prepareChangelog,
	previousStableTag,
	updateChangelogContent,
} from "../../../scripts/changelog.ts";

const script = resolve("../../scripts/changelog.ts");
const dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function gitFixture() {
	const dir = mkdtempSync(join(tmpdir(), "dibs-changelog-"));
	dirs.push(dir);
	const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
	git("init", "-q");
	git("config", "user.email", "test@example.com");
	git("config", "user.name", "Test");
	git("config", "commit.gpgsign", "false");
	git("config", "tag.gpgsign", "false");
	git("config", "core.fsmonitor", "false");
	return { dir, git };
}

test("hasChangelogVersion matches exact version headings only", () => {
	const text = "# Changelog\n\n## 0.1.8\n\n- Entry\n\n## 0.1.9-dev.0\n\n- Dev\n";
	expect(hasChangelogVersion(text, "0.1.8")).toBe(true);
	expect(hasChangelogVersion(text, "0.1.9")).toBe(false);
	expect(hasChangelogVersion(text, "0.1")).toBe(false);
	expect(hasChangelogVersion("# Changelog\n\n## [0.2.0]\n", "0.2.0")).toBe(true);
	expect(hasChangelogVersion("# Changelog\n\n## v0.2.0\n", "0.2.0")).toBe(true);
});

test("filterReleaseCommits skips release commits and empty lines", () => {
	expect(
		filterReleaseCommits([
			"Add new feature",
			"Release v0.1.9-dev.1",
			"  ",
			"Fix edge case (#42)",
			"Release v0.1.8",
		]),
	).toEqual(["Add new feature", "Fix edge case (#42)"]);
});

test("updateChangelogContent prepends a new release section above existing versions", () => {
	const existing = "# Changelog\n\n## 0.1.8\n\n- Old entry\n";
	const { content, changed } = updateChangelogContent(existing, "0.1.9", [
		"Fix packaging (#1)",
		"Add setup check",
	]);
	expect(changed).toBe(true);
	expect(content).toBe(
		"# Changelog\n\n## 0.1.9\n\n- Fix packaging (#1)\n- Add setup check\n\n## 0.1.8\n\n- Old entry\n",
	);
});

test("updateChangelogContent promotes non-empty Unreleased section to the new version", () => {
	const existing = "# Changelog\n\n## Unreleased\n\n- Hand-written note A\n- Hand-written note B\n\n## 0.1.8\n\n- Old entry\n";
	const { content, changed } = updateChangelogContent(existing, "0.1.9", ["Commit ignored when curated"]);
	expect(changed).toBe(true);
	expect(content).toBe(
		"# Changelog\n\n## 0.1.9\n\n- Hand-written note A\n- Hand-written note B\n\n## 0.1.8\n\n- Old entry\n",
	);
});

test("updateChangelogContent fills an empty or comment-only Unreleased section from commits", () => {
	const existing = "# Changelog\n\n## Unreleased\n\n<!-- add notes -->\n\n## 0.1.8\n\n- Old entry\n";
	const { content, changed } = updateChangelogContent(existing, "0.1.9", ["Fix bug"]);
	expect(changed).toBe(true);
	expect(content).toBe("# Changelog\n\n## 0.1.9\n\n- Fix bug\n\n## 0.1.8\n\n- Old entry\n");
});

test("updateChangelogContent leaves an existing version section untouched", () => {
	const existing = "# Changelog\n\n## 0.1.9\n\n- Manual release notes\n";
	const { content, changed } = updateChangelogContent(existing, "0.1.9", ["Other commit"]);
	expect(changed).toBe(false);
	expect(content).toBe(existing);
});

test("updateChangelogContent creates a changelog when missing and preserves preamble text", () => {
	const fresh = updateChangelogContent("", "0.1.0", ["Initial commit"]);
	expect(fresh.changed).toBe(true);
	expect(fresh.content).toBe("# Changelog\n\n## 0.1.0\n\n- Initial commit\n");

	const withPreamble = updateChangelogContent(
		"# Changelog\r\n\r\nRelease notes.\r\n\r\n## 0.1.0\r\n\r\n- First\r\n",
		"0.1.1",
		["Second"],
	);
	expect(withPreamble.content).toBe("# Changelog\n\nRelease notes.\n\n## 0.1.1\n\n- Second\n\n## 0.1.0\n\n- First\n");
});

test("updateChangelogContent throws when no Unreleased entries and no commits exist", () => {
	expect(() => updateChangelogContent("# Changelog\n\n## 0.1.8\n\n- Old\n", "0.1.9", [], "v0.1.8")).toThrow(
		"No changes found since v0.1.8 for CHANGELOG.md",
	);
});

test("prepareChangelog collects commits since the previous stable tag and skips dev prereleases", () => {
	const { dir, git } = gitFixture();
	writeFileSync(join(dir, "CHANGELOG.md"), "# Changelog\n\n## 0.1.8\n\n- Old entry\n");
	git("add", ".");
	git("commit", "-qm", "Release v0.1.8");
	git("tag", "-a", "v0.1.8", "-m", "v0.1.8");

	writeFileSync(join(dir, "a.txt"), "1");
	git("add", ".");
	git("commit", "-qm", "Add feature A");

	writeFileSync(join(dir, "dev.txt"), "dev");
	git("add", ".");
	git("commit", "-qm", "Release v0.1.9-dev.0");
	git("tag", "-a", "v0.1.9-dev.0", "-m", "v0.1.9-dev.0");

	writeFileSync(join(dir, "b.txt"), "2");
	git("add", ".");
	git("commit", "-qm", "Fix bug B");

	expect(previousStableTag(dir)).toBe("v0.1.8");
	expect(collectChangesSince("v0.1.8", dir)).toEqual(["Fix bug B", "Add feature A"]);

	const prepared = prepareChangelog("0.1.9", dir);
	expect(prepared.fromTag).toBe("v0.1.8");
	expect(prepared.changed).toBe(true);
	expect(prepared.content).toBe(
		"# Changelog\n\n## 0.1.9\n\n- Fix bug B\n- Add feature A\n\n## 0.1.8\n\n- Old entry\n",
	);
});

test("prepareChangelog excludes merge commits while keeping merged branch commits", () => {
	const { dir, git } = gitFixture();
	writeFileSync(join(dir, "CHANGELOG.md"), "# Changelog\n\n## 0.1.0\n\n- Initial\n");
	git("add", ".");
	git("commit", "-qm", "Release v0.1.0");
	git("tag", "v0.1.0");

	git("checkout", "-qb", "feat");
	writeFileSync(join(dir, "feat.txt"), "x");
	git("add", ".");
	git("commit", "-qm", "Implement feature X");

	git("checkout", "-q", "-");
	writeFileSync(join(dir, "main.txt"), "y");
	git("add", ".");
	git("commit", "-qm", "Fix main issue");
	git("merge", "--no-ff", "-qm", "Merge branch 'feat'", "feat");

	const prepared = prepareChangelog("0.1.1", dir);
	expect(prepared.commits).toContain("Implement feature X");
	expect(prepared.commits).toContain("Fix main issue");
	expect(prepared.commits).not.toContain("Merge branch 'feat'");
});

test("changelog CLI supports --dry-run, writing CHANGELOG.md, and skipping prereleases", () => {
	const { dir, git } = gitFixture();
	const initial = "# Changelog\n\n## 0.1.8\n\n- Old\n";
	writeFileSync(join(dir, "CHANGELOG.md"), initial);
	git("add", ".");
	git("commit", "-qm", "Release v0.1.8");
	git("tag", "v0.1.8");

	writeFileSync(join(dir, "a.txt"), "1");
	git("add", ".");
	git("commit", "-qm", "Automate changelog");

	const dry = spawnSync(process.execPath, [script, "0.1.9", "--dry-run"], { cwd: dir, encoding: "utf8" });
	expect(dry.status).toBe(0);
	expect(dry.stdout).toBe("# Changelog\n\n## 0.1.9\n\n- Automate changelog\n\n## 0.1.8\n\n- Old\n");
	expect(readFileSync(join(dir, "CHANGELOG.md"), "utf8")).toBe(initial);

	const dev = spawnSync(process.execPath, [script, "0.1.9-dev.0"], { cwd: dir, encoding: "utf8" });
	expect(dev.status).toBe(0);
	expect(dev.stdout).toContain("Skipping CHANGELOG.md update for prerelease 0.1.9-dev.0");
	expect(readFileSync(join(dir, "CHANGELOG.md"), "utf8")).toBe(initial);

	const write = spawnSync(process.execPath, [script, "0.1.9"], { cwd: dir, encoding: "utf8" });
	expect(write.status).toBe(0);
	expect(readFileSync(join(dir, "CHANGELOG.md"), "utf8")).toBe(
		"# Changelog\n\n## 0.1.9\n\n- Automate changelog\n\n## 0.1.8\n\n- Old\n",
	);
});
