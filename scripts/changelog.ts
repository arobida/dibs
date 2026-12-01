// Generate and update CHANGELOG.md entries for stable releases.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const STABLE_TAG_RE = /^v\d+\.\d+\.\d+$/;
const RELEASE_COMMIT_RE = /^Release v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const UNRELEASED_HEADING_RE = /^##\s+\[?Unreleased\]?\s*$/i;
const SECTION_HEADING_RE = /^##\s+/;

export function isStableVersion(version: string): boolean {
	return !version.includes("-");
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function trimLeadingBlankLines(lines: string[]): string[] {
	let start = 0;
	while (start < lines.length && lines[start].trim() === "") start++;
	return lines.slice(start);
}

function trimTrailingBlankLines(lines: string[]): string[] {
	let end = lines.length;
	while (end > 0 && lines[end - 1].trim() === "") end--;
	return lines.slice(0, end);
}

function trimBlankEdges(lines: string[]): string[] {
	return trimTrailingBlankLines(trimLeadingBlankLines(lines));
}

export function hasChangelogVersion(changelog: string, version: string): boolean {
	const normalized = changelog.replace(/\r\n/g, "\n");
	const re = new RegExp(`^##\\s+\\[?v?${escapeRegExp(version)}\\]?(?:\\s|$)`, "m");
	return re.test(normalized);
}

export function filterReleaseCommits(subjects: string[]): string[] {
	const result: string[] = [];
	for (const raw of subjects) {
		const subject = raw.trim();
		if (!subject) continue;
		if (RELEASE_COMMIT_RE.test(subject)) continue;
		result.push(subject);
	}
	return result;
}

export function previousStableTag(cwd = process.cwd(), excludeVersion?: string): string | null {
	const output = execFileSync("git", ["tag", "--merged", "HEAD", "--sort=-v:refname"], { cwd, encoding: "utf8" });
	const excluded = excludeVersion ? `v${excludeVersion}` : null;
	for (const raw of output.split("\n")) {
		const tag = raw.trim();
		if (!tag || tag === excluded) continue;
		if (STABLE_TAG_RE.test(tag)) return tag;
	}
	return null;
}

export function collectChangesSince(fromTag: string | null, cwd = process.cwd()): string[] {
	const range = fromTag ? `${fromTag}..HEAD` : "HEAD";
	const output = execFileSync("git", ["log", "--no-merges", "--format=%s", range], { cwd, encoding: "utf8" });
	return filterReleaseCommits(output.split("\n"));
}

function requireCommits(commits: string[], fromTag?: string | null): string[] {
	const filtered = filterReleaseCommits(commits);
	if (filtered.length === 0) {
		const since = fromTag ? ` since ${fromTag}` : "";
		throw new Error(`No changes found${since} for CHANGELOG.md (add entries under ## Unreleased or commit changes first)`);
	}
	return filtered;
}

function joinBlocks(blocks: string[][]): string {
	const nonEmpty = blocks.filter((b) => b.length > 0);
	return `${nonEmpty.map((b) => b.join("\n")).join("\n\n")}\n`;
}

export function updateChangelogContent(
	changelog: string,
	version: string,
	commits: string[],
	fromTag?: string | null,
): { content: string; changed: boolean } {
	if (hasChangelogVersion(changelog, version)) {
		return { content: changelog, changed: false };
	}

	const normalized = changelog.replace(/\r\n/g, "\n");
	const lines = normalized.split("\n");
	const headingIndices: number[] = [];
	let unreleasedIdx = -1;

	for (let i = 0; i < lines.length; i++) {
		if (SECTION_HEADING_RE.test(lines[i])) {
			headingIndices.push(i);
			if (unreleasedIdx === -1 && UNRELEASED_HEADING_RE.test(lines[i])) {
				unreleasedIdx = i;
			}
		}
	}

	if (unreleasedIdx !== -1) {
		const nextHeadingIdx = headingIndices.find((idx) => idx > unreleasedIdx) ?? lines.length;
		const body = trimBlankEdges(lines.slice(unreleasedIdx + 1, nextHeadingIdx));
		const hasCuratedEntries = body.join("\n").replace(/<!--[\s\S]*?-->/g, "").trim().length > 0;
		const sectionBody = hasCuratedEntries
			? body
			: requireCommits(commits, fromTag).map((subject) => `- ${subject}`);
		const before = trimTrailingBlankLines(lines.slice(0, unreleasedIdx));
		const after = trimBlankEdges(lines.slice(nextHeadingIdx));
		const content = joinBlocks([before, [`## ${version}`, "", ...sectionBody], after]);
		return { content, changed: true };
	}

	const bullets = requireCommits(commits, fromTag).map((subject) => `- ${subject}`);
	const newSection = [`## ${version}`, "", ...bullets];

	if (headingIndices.length > 0) {
		const firstHeadingIdx = headingIndices[0];
		const before = trimBlankEdges(lines.slice(0, firstHeadingIdx));
		const header = before.length > 0 ? before : ["# Changelog"];
		const after = trimBlankEdges(lines.slice(firstHeadingIdx));
		return { content: joinBlocks([header, newSection, after]), changed: true };
	}

	const existing = trimBlankEdges(lines);
	const header = existing.length > 0 ? existing : ["# Changelog"];
	return { content: joinBlocks([header, newSection]), changed: true };
}

export interface PreparedChangelog {
	path: string;
	content: string;
	changed: boolean;
	fromTag: string | null;
	commits: string[];
}

export function prepareChangelog(version: string, cwd = process.cwd()): PreparedChangelog {
	const path = join(cwd, "CHANGELOG.md");
	const existing = existsSync(path) ? readFileSync(path, "utf8") : "";
	if (hasChangelogVersion(existing, version)) {
		return { path, content: existing, changed: false, fromTag: null, commits: [] };
	}
	const fromTag = previousStableTag(cwd, version);
	const commits = collectChangesSince(fromTag, cwd);
	const { content, changed } = updateChangelogContent(existing, version, commits, fromTag);
	return { path, content, changed, fromTag, commits };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
	const args = process.argv.slice(2);
	const dryRun = args.includes("--dry-run");
	const version = args.find((a) => !a.startsWith("-"));
	if (!version || !/^\d+\.\d+\.\d+(?:-dev\.\d+)?$/.test(version)) {
		throw new Error("usage: nub run changelog <x.y.z> [--dry-run]");
	}
	if (!isStableVersion(version)) {
		console.log(`Skipping CHANGELOG.md update for prerelease ${version}`);
		process.exit(0);
	}
	const result = prepareChangelog(version);
	if (dryRun) {
		process.stdout.write(result.content);
	} else if (result.changed) {
		writeFileSync(result.path, result.content);
		console.log(`Updated CHANGELOG.md for ${version}`);
	} else {
		console.log(`CHANGELOG.md already contains ${version}`);
	}
}
