// Bump all packages in lockstep, update CHANGELOG.md for stable releases, tag the repo vX.Y.Z, push, and publish.
// "dev" cuts a prerelease for testing. Pass --no-publish to leave publishing to CI or `vp run release`.
import $ from "dax";
import { readFile, writeFile } from "node:fs/promises";
import { prepareChangelog } from "./changelog.ts";
import { isStableVersion, isVersionString, nextVersion, npmDistTag } from "./versioning.ts";

const files = [
	"packages/dibs/package.json",
	"plugins/pi/package.json",
	"plugins/opencode/package.json",
	"packages/dibs/jsr.json",
	"plugins/claude-code/.claude-plugin/plugin.json",
	"plugins/codex/plugin.json",
];
const marketplace = ".claude-plugin/marketplace.json";
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const noPublish = args.includes("--no-publish");
const inc = args.find((a) => !a.startsWith("-"));
if (!inc || !["patch", "minor", "major", "dev"].includes(inc) && !isVersionString(inc)) {
	throw new Error("usage: vp run bump <patch|minor|major|dev|x.y.z> [--dry-run] [--no-publish]");
}
if ((await $`git status --porcelain`.text()).trim()) throw new Error("commit or stash your changes first");

const { version: current } = JSON.parse(await readFile(files[0], "utf8"));
const version = nextVersion(current, inc);
const stable = isStableVersion(version);
const distTag = npmDistTag(version);
const branch = (await $`git branch --show-current`.text()).trim();
if (stable && branch !== "main") throw new Error("stable releases come from main; use `vp run bump dev` to test from a branch");
await $`git fetch origin --tags`;
if (stable) {
	await $`git fetch origin main`;
	if ((await $`git rev-parse HEAD`.text()).trim() !== (await $`git rev-parse origin/main`.text()).trim()) {
		throw new Error("main is not in sync with origin/main");
	}
}

const changelog = stable ? prepareChangelog(version) : null;
const commitFiles = [...files, marketplace, ...(changelog?.changed ? ["CHANGELOG.md"] : [])];

if (dryRun) {
	console.log(`bump dry-run: ${current} -> ${version} (${stable ? "stable/latest" : "dev"} dist-tag ${distTag})`);
	console.log(`branch: ${branch}`);
	console.log(`would update: ${commitFiles.join(", ")}`);
	if (changelog?.changed) console.log(`CHANGELOG.md: add ## ${version}`);
	else if (stable) console.log(`CHANGELOG.md: already has ## ${version}`);
	else console.log("CHANGELOG.md: unchanged for prerelease");
	console.log(`would commit, tag v${version}, and push atomically`);
	console.log(noPublish ? "would skip publish (--no-publish)" : "would run: deadbolt run --env-file .env.tpl -- node scripts/release.ts --jsr");
	process.exit(0);
}

await $`vp run check`;
await $`vp run build`;
for (const f of files) {
	const json = JSON.parse(await readFile(f, "utf8"));
	json.version = version;
	await writeFile(f, `${JSON.stringify(json, null, 2)}\n`);
}
const market = JSON.parse(await readFile(marketplace, "utf8"));
for (const plugin of market.plugins ?? []) plugin.version = version;
await writeFile(marketplace, `${JSON.stringify(market, null, 2)}\n`);
if (changelog?.changed) {
	await writeFile(changelog.path, changelog.content);
}
await $`git add ${commitFiles}`;
await $`git commit -m ${`Release v${version}`} -- ${commitFiles}`;
await $`git tag -a v${version} -m v${version}`;
await $`git push --atomic origin HEAD ${`refs/tags/v${version}`}`;

if (noPublish) {
	console.log(`Tagged v${version} and pushed. Publish with CI on the tag, or run: vp run release --jsr`);
	process.exit(0);
}

// deadbolt supplies NPM_TOKEN and JSR_TOKEN from .env.tpl
await $`deadbolt run --env-file .env.tpl -- node scripts/release.ts --jsr`;
