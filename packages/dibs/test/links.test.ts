import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { doctor } from "../src/core/doctor.ts";
import { addLink, link, openStore, resolveLink } from "../src/core/store.ts";
import { runFile } from "../src/core/tasks.ts";
import { runTool } from "../src/core/tools.ts";
import type { Ctx } from "../src/core/ctx.ts";

let dir: string, home: string;
const locked: string[] = [];
const lockDown = (...paths: string[]) => paths.forEach((p) => { chmodSync(p, 0o555); locked.push(p); });
const at = (cwd: string, trusted = true) => ({ cwd, trusted: () => trusted, sessionId: () => dir, exec: vi.fn() }) as unknown as Ctx;
const project = (name: string): Ctx => { const cwd = join(dir, name); mkdirSync(cwd, { recursive: true }); return at(cwd); };
const create = async (ctx: Ctx, name: string) => /Created task (\S+)/.exec(await runFile(openStore(ctx).file, ["create", name]))![1];
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "dibs-links-"));
	home = join(dir, "home");
	vi.stubEnv("DIBS_HOME", home); vi.stubEnv("DIBS_FILE", ""); vi.stubEnv("DIBS_SCOPE", "");
});
afterEach(() => {
	locked.splice(0).forEach((p) => chmodSync(p, 0o755));
	vi.unstubAllEnvs();
	rmSync(dir, { recursive: true, force: true });
});

test("two copies of one project id each resolve their own task", async () => {
	const a = project("a"), id = await create(a, "Shared"), url = link(a, id);
	cpSync(a.cwd, join(dir, "copy", "a"), { recursive: true });
	const b = at(join(dir, "copy", "a"));
	await runFile(openStore(b).file, ["complete", id]); // b is now the registered copy
	const only = await create(b, "Only in b"), onlyUrl = link(b, only);
	expect(resolveLink(url, a)).toContain("State: open");
	expect(resolveLink(url, b)).toContain("State: completed");
	expect(() => resolveLink(onlyUrl, a)).toThrow("Task not found");
	expect((await runTool(a, "resolve", { url }, {} as any)).text).toContain("State: open");
	// Another project, and an untrusted folder, go through the registry.
	const other = project("other");
	expect(resolveLink(url, other)).toContain("State: completed");
	expect(resolveLink(url, at(a.cwd, false))).toContain("State: completed");
	expect(existsSync(join(other.cwd, ".dibs"))).toBe(false);
});

test("the current project's global-scope store is read", async () => {
	vi.stubEnv("DIBS_SCOPE", "global");
	const a = project("a"), url = link(a, await create(a, "Global"));
	expect(resolveLink(url, a)).toContain("Global");
});

test.each([["DIBS_FILE", "other.jsonl"], ["DIBS_SCOPE", "temp"]])("%s does not hide the registered store", async (key, value) => {
	const a = project("a"), url = link(a, await create(a, "Registered"));
	vi.stubEnv(key, value);
	expect(resolveLink(url, a)).toContain("Registered");
});

test("resolve does not create files in the current project", async () => {
	const a = project("a"), url = link(a, await create(a, "T")), fresh = project("fresh");
	rmSync(home, { recursive: true });
	expect(() => resolveLink(url, fresh)).toThrow("Unknown project");
	expect(existsSync(home)).toBe(false);
	expect(readdirSync(fresh.cwd)).toEqual([]);
});

test("a name with brackets and a backslash resolves from its own link", async () => {
	const a = project("a"), name = "Fix [auth] bug \\o/", md = link(a, await create(a, name));
	expect(md).toMatch(/^\[Fix \\\[auth\\\] bug \\\\o\/\]\(dibs:\/\//);
	expect(resolveLink(md, a)).toContain(name);
	expect(resolveLink(`- ${md}`, a)).toContain(name);
	expect(resolveLink(md.slice(md.indexOf("dibs://"), -1), a)).toContain(name);
	writeFileSync(join(a.cwd, "plan.md"), `${md}\n`);
	execFileSync("git", ["init", "-q"], { cwd: a.cwd });
	execFileSync("git", ["add", "plan.md"], { cwd: a.cwd });
	expect(doctor(a).checks).toContainEqual(expect.objectContaining({ name: "links", status: "pass", message: "1 dibs:// link(s) resolve to open tasks." }));
});

test("link fails for an unregistered store", async () => {
	await create(project("old"), "x");
	lockDown(home, join(home, "projects"));
	const fresh = project("new"), id = await create(fresh, "T");
	expect(() => link(fresh, id)).toThrow(/could not be resolved later.*projects\.jsonl is not writable.*for example outside a sandbox/);
	await expect(addLink(fresh, id, "notes.md")).rejects.toThrow("outside a sandbox");
	expect(existsSync(join(fresh.cwd, "notes.md"))).toBe(false);
});

test.each([
	["backtick", "```sh", "```"],
	["tilde", "~~~", "~~~~"],
	["indented long", "   ````md", "````"],
])("headings inside a %s fence are ignored", async (_, open, close) => {
	const a = project("a"), id = await create(a, "T"), item = `- ${link(a, id)}`, path = join(a.cwd, "plan.md");
	// The fence holds the wanted heading, a same-level comment and a shorter or info-string non-closer.
	const fence = `${open}\n## Next\n# comment\n\`\`\`x\n${close}`;
	writeFileSync(path, `${fence}\n## Next\n${fence}\n\n## Done\n`);
	await addLink(a, id, "plan.md", "Next");
	expect(readFileSync(path, "utf8")).toBe(`${fence}\n## Next\n${fence}\n${item}\n\n## Done\n`);
});

test("an unclosed fence runs to the end, and CRLF fences close", async () => {
	const a = project("a"), id = await create(a, "T"), path = join(a.cwd, "plan.md");
	writeFileSync(path, "```\n## Next\n");
	await expect(addLink(a, id, "plan.md", "Next")).rejects.toThrow("No heading");
	writeFileSync(path, "```\r\n# c\r\n```\r\n## Next\r\n");
	await addLink(a, id, "plan.md", "Next");
	expect(readFileSync(path, "utf8")).toBe(`\`\`\`\r\n# c\r\n\`\`\`\r\n## Next\n- ${link(a, id)}\n`);
});

test("addLink keeps the file mode and a symlink", async () => {
	const a = project("a"), id = await create(a, "T"), real = join(a.cwd, "real.md"), alias = join(a.cwd, "alias.md");
	writeFileSync(real, "# Notes\n");
	chmodSync(real, 0o666); // wider than the umask allows a new file
	symlinkSync("real.md", alias);
	const inode = statSync(real).ino;
	await addLink(a, id, "alias.md");
	expect(lstatSync(alias).isSymbolicLink()).toBe(true);
	expect(statSync(real).mode & 0o777).toBe(0o666);
	expect(statSync(real).ino).not.toBe(inode); // renamed over, not rewritten in place
	expect(readFileSync(real, "utf8")).toContain("dibs://");
	expect(readdirSync(a.cwd).sort()).toEqual([".dibs", "alias.md", "real.md"]);
});

test("addLink leaves a read-only file alone", async () => {
	const a = project("a"), id = await create(a, "T"), path = join(a.cwd, "plan.md");
	writeFileSync(path, "# Notes\n", { mode: 0o444 });
	await expect(addLink(a, id, "plan.md")).rejects.toThrow("EACCES");
	expect(readFileSync(path, "utf8")).toBe("# Notes\n");
});
