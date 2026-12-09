// Publish every package at the repo tag v<version> on HEAD, skipping registry versions already live.
// Stable versions go to npm "latest" and must be on origin/main; X.Y.Z-dev.N versions go to npm "dev" from any branch.
import $ from "dax";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { hasChangelogVersion, isStableVersion } from "./changelog.ts";
import { npmDistTag } from "./versioning.ts";

const dirs = ["packages/dibs", "plugins/pi", "plugins/opencode"];
const dryRun = process.argv.includes("--dry-run");
const wantJsr = process.argv.includes("--jsr") || Boolean(process.env.JSR_TOKEN?.trim());

if ((await $`git status --porcelain`.text()).trim()) throw new Error("commit or stash your changes first");
const { version } = JSON.parse(await readFile("packages/dibs/package.json", "utf8"));
for (const f of [...dirs.slice(1).map((d) => `${d}/package.json`), "packages/dibs/jsr.json", "plugins/claude-code/.claude-plugin/plugin.json", "plugins/codex/plugin.json"]) {
	const v = JSON.parse(await readFile(f, "utf8")).version;
	if (v !== version) throw new Error(`${f} version ${v} does not match ${version}`);
}
const market = JSON.parse(await readFile(".claude-plugin/marketplace.json", "utf8"));
for (const plugin of market.plugins ?? []) {
	if (plugin.version !== version) throw new Error(`.claude-plugin/marketplace.json plugin ${plugin.name} version ${plugin.version} does not match ${version}`);
}
const stable = isStableVersion(version);
if (stable) {
	const changelog = await readFile("CHANGELOG.md", "utf8").catch(() => "");
	if (!hasChangelogVersion(changelog, version)) throw new Error(`CHANGELOG.md does not contain a section for ${version}`);
}
const tag = `v${version}`;
const head = (await $`git rev-parse HEAD`.text()).trim();
const tagCommit = (await $`git rev-list -n 1 ${tag}`.noThrow().text()).trim();
if (tagCommit !== head) throw new Error(`${tag} does not point to HEAD`);
const localTag = (await $`git rev-parse ${`refs/tags/${tag}`}`.text()).trim();
const remoteTag = (await $`git ls-remote --tags origin ${`refs/tags/${tag}`}`.text()).trim().split(/\s+/)[0];
if (!remoteTag || localTag !== remoteTag) throw new Error(`${tag} is not pushed to origin or differs from the remote tag`);
if (stable) {
	const fetchedMain = await $`git fetch origin main`.noThrow();
	const onMain = fetchedMain.code === 0 && (await $`git merge-base --is-ancestor ${head} origin/main`.noThrow()).code === 0;
	if (!onMain) throw new Error(`stable ${tag} must be reachable from origin/main`);
}
const distTag = npmDistTag(version);

async function resolveJsrToken(): Promise<string> {
	const fromEnv = process.env.JSR_TOKEN?.trim();
	if (fromEnv) return fromEnv;
	if (!process.argv.includes("--jsr")) return "";
	if (process.platform !== "darwin") {
		throw new Error("JSR_TOKEN is required on non-macOS hosts when using --jsr (Keychain lookup is macOS-only)");
	}
	const result = await $`security find-generic-password -s jsr-token -w`.stdout("piped").noThrow(); // piped: inherited stdout prints the token and leaves .stdout unreadable
	if (result.code !== 0) {
		throw new Error("JSR Keychain entry `jsr-token` not found; set JSR_TOKEN or run: security add-generic-password -U -a \"$USER\" -s jsr-token -w");
	}
	return result.stdout.trim();
}

const npmLive = async (name: string, ver: string, tries = 1) => {
	for (let i = 0; i < tries; i++) {
		if (i) await sleep(3000); // a token publish is staged and goes live after about two minutes
		// ask the registry directly: nub view serves cached metadata and misses a fresh publish for minutes
		const meta = await fetch(`https://registry.npmjs.org/${name.replace("/", "%2F")}`, { headers: { "cache-control": "no-cache" } });
		if (!meta.ok && meta.status !== 404) throw new Error(`npm registry returned ${meta.status} for ${name}`);
		if (meta.ok && ver in ((await meta.json()).versions ?? {})) return true;
	}
	return false;
};
const jsrLive = async (name: string, ver: string) => {
	const meta = await fetch(`https://jsr.io/${name}/meta.json`, { headers: { "cache-control": "no-cache" } });
	if (!meta.ok && meta.status !== 404) throw new Error(`JSR returned ${meta.status} for ${name}`);
	return ver in (meta.ok ? (await meta.json()).versions ?? {} : {});
};

if (dryRun) {
	console.log(`release dry-run: ${tag} on ${head.slice(0, 12)} (${stable ? "stable" : "dev"}, npm dist-tag ${distTag})`);
	for (const dir of dirs) {
		const { name } = JSON.parse(await readFile(`${dir}/package.json`, "utf8"));
		const live = await npmLive(name, version);
		console.log(`npm ${name}@${version}: ${live ? "already live (skip)" : `would publish --tag ${distTag}`}`);
	}
	const jsr = JSON.parse(await readFile("packages/dibs/jsr.json", "utf8"));
	const jsrIsLive = await jsrLive(jsr.name, version);
	if (!wantJsr) console.log(`jsr ${jsr.name}@${version}: skipped (pass --jsr or set JSR_TOKEN)`);
	else console.log(`jsr ${jsr.name}@${version}: ${jsrIsLive ? "already live (skip)" : "would publish"}`);
	process.exit(0);
}

// NPM_TOKEN (e.g. from the Keychain via `nub run release`) overrides ~/.npmrc; npm expands ${NPM_TOKEN} itself, so the token never touches disk.
if (process.env.NPM_TOKEN?.trim()) {
	const npmrc = join(tmpdir(), "dibs-release.npmrc");
	await writeFile(npmrc, "//registry.npmjs.org/:_authToken=${NPM_TOKEN}\n");
	process.env.NPM_CONFIG_USERCONFIG = npmrc;
}
// An expired npm token makes publish fail with a misleading 404, so check the login first.
if ((await $`nub whoami`.quiet().noThrow()).code) throw new Error("not logged in to npm: run `nub login`");
// A package that requires 2FA may stage a token-only publish; pass NPM_OTP to release it.
const otp = process.env.NPM_OTP ? ["--otp", process.env.NPM_OTP] : [];
const jsrToken = wantJsr ? await resolveJsrToken() : "";

// Rebuild before publishing so retries never ship stale artifacts
await $`nub run build`;

// core first: the agent packages depend on it
for (const dir of dirs) {
	const { name } = JSON.parse(await readFile(`${dir}/package.json`, "utf8"));
	if (await npmLive(name, version)) { console.log(`npm ${name}@${version}: already published, skipping`); continue; }
	const pub = await $`nub publish --access public --tag ${distTag} ${otp} ${stable ? [] : ["--no-git-checks"]}`.cwd(dir).noThrow();
	if (pub.code !== 0) {
		console.error(`nub publish exited ${pub.code}`); // its output already went to the terminal
	}
	console.log(`waiting for npm to release ${name}@${version}…`);
	if (!(await npmLive(name, version, 60))) {
		throw new Error(`npm ${name}@${version} did not publish${pub.code !== 0 ? ` (publish exited ${pub.code})` : ""}; if 2FA is required, rerun with NPM_OTP=<code> nub run release`);
	}
}

// Only core goes to JSR: Pi and opencode install plugins from npm, and JSR can't resolve their host-provided imports.
// JSR has no dist-tags, but it never resolves a bare import to a prerelease, so dev versions are safe there.
const jsr = JSON.parse(await readFile("packages/dibs/jsr.json", "utf8"));
if (!wantJsr) {
	console.log(`jsr ${jsr.name}@${version}: skipped (pass --jsr or set JSR_TOKEN)`);
} else if (await jsrLive(jsr.name, version)) {
	console.log(`jsr ${jsr.name}@${version}: already published, skipping`);
} else {
	await $`cp README.md CHANGELOG.md LICENSE packages/dibs/`; // JSR does not run prepack
	await $`nub dlx jsr publish ${jsrToken ? ["--token", jsrToken] : []}`.cwd("packages/dibs");
}
