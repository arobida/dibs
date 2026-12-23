// End-to-end test of every agent plugin against this checkout: packs the local build, installs it the way each
// host does, sends one real prompt, then checks the recorded tool calls and the task store, not the agent's words.
// Usage: vp run test:e2e [pi claude-code codex opencode cursor]   (spends model tokens; needs each CLI signed in)
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Task } from "../../src/core/todo.ts";

type Call = { name: string; args: any; error: boolean; text: string; done: boolean };
interface Host {
	/** Installs the local build into the run folder; returns the installed SKILL.md. */
	install(r: Run): string;
	command(r: Run): string[];
	env?(r: Run): Record<string, string>;
}
type Run = { dir: string; work: string; env: NodeJS.ProcessEnv };

const repo = resolve(import.meta.dirname, "../../../..");
const dev = process.env.DIBS_DEV_DIR ?? join(repo, "../dibs-dev");
const timeoutMs = 8 * 60_000;
const codeWord = `dibs-${randomBytes(4).toString("hex")}`; // random, so only an agent that loaded this skill copy can repeat it
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const jsonLines = (text: string): any[] => text.split("\n").flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); // a killed host can cut the last line
const text = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";

mkdirSync(join(dev, "plugins"), { recursive: true });
const root = mkdtempSync(join(dev, "plugins/run-"));
const pkg = join(root, "pkg/node_modules/@dibs.ai");
const tgz = join(root, "tgz");
const tarballs = () => readdirSync(tgz).map((f) => join(tgz, f));
const piPackage = (r: Run) => join(r.dir, "pi/npm/node_modules/@dibs.ai/pi");
const claudePlugin = (r: Run): string => readJson(join(r.dir, "claude/plugins/installed_plugins.json")).plugins["dibs@dibs"][0].installPath;
const shippedSkill = () => readFileSync(join(repo, "packages/dibs/skills/dibs/SKILL.md"), "utf8");

/** Runs the real `dibs setup`; extra points the host at a throwaway config folder, so the user's own install is untouched. */
const setup = (agent: string, skill: string, extra: Record<string, string> = {}) => (r: Run) => {
	execFileSync("dibs", ["setup", agent, "--yes"], { cwd: r.work, env: { ...r.env, ...extra }, stdio: "pipe" });
	return join(r.work, skill);
};
/** Puts a wrapper for a real command first on PATH; `edit` is shell run for each argument in $a. */
function wrap(r: Run, command: string, edit: string) {
	const real = execFileSync("which", [command], { encoding: "utf8", env: r.env }).trim();
	const path = join(r.dir, "bin", command);
	writeFileSync(path, `#!/bin/sh\nfor a do shift; ${edit}; done\nexec '${real}' "$@"\n`);
	chmodSync(path, 0o755);
	return () => rmSync(path);
}

const hosts: Record<string, Host> = {
	pi: {
		// Setup runs `pi install npm:@dibs.ai/pi`; the npm wrapper swaps that package for the packed tarballs.
		install(r) {
			const unwrap = wrap(r, "npm", `case $a in @dibs.ai/pi*) set -- "$@" '${tarballs().join("' '")}' ;; *) set -- "$@" "$a" ;; esac`);
			setup("pi", "", { PI_CODING_AGENT_DIR: join(r.dir, "pi") })(r);
			unwrap();
			return join(piPackage(r), "skills/dibs/SKILL.md");
		},
		command: (r) => ["pi", "-p", "--mode", "json", "--model", "openai/gpt-6-luna", "--thinking", "low", "--no-session", "--approve", "-ne", "-ns", "-e", join(piPackage(r), "index.ts"), "--skill", join(piPackage(r), "skills")],
	},
	"claude-code": {
		install(r) {
			// Setup adds the arobida/dibs marketplace from GitHub; the wrapper swaps in this checkout.
			const unwrap = wrap(r, "claude", `[ "$a" = arobida/dibs ] && a='${repo}'; set -- "$@" "$a"`);
			setup("claude-code", "", { CLAUDE_CONFIG_DIR: join(r.dir, "claude") })(r);
			unwrap();
			const plugin = claudePlugin(r);
			// Published manifests run npx @latest; the only change is to point them at the local build.
			const mcp = readJson(join(plugin, ".mcp.json"));
			Object.assign(mcp.mcpServers.dibs, { command: "dibs", args: ["mcp"] });
			writeFileSync(join(plugin, ".mcp.json"), JSON.stringify(mcp));
			const hooks = join(plugin, "hooks/hooks.json");
			writeFileSync(hooks, readFileSync(hooks, "utf8").replaceAll("npx -y @dibs.ai/dibs@latest", "dibs"));
			execFileSync("claude", ["plugin", "validate", plugin], { stdio: "pipe" });
			return join(plugin, "skills/dibs/SKILL.md");
		},
		command: (r) => ["claude", "-p", "--model", "claude-haiku-5-5", "--effort", "low", "--plugin-dir", claudePlugin(r), "--setting-sources", "project", "--no-session-persistence", "--output-format", "stream-json", "--verbose", "--allowedTools", "mcp__plugin_dibs_dibs,Skill", "--permission-mode", "acceptEdits"],
	},
	codex: {
		// Setup writes a throwaway CODEX_HOME. The run passes that entry with -c and signs in from the real home, so no credential is copied.
		env: (r) => ({ CODEX_HOME: join(r.dir, "codex") }),
		install(r) {
			mkdirSync(r.env.CODEX_HOME!);
			return setup("codex", ".agents/skills/dibs/SKILL.md")(r);
		},
		command(r) {
			const { transport: t } = JSON.parse(execFileSync("codex", ["mcp", "get", "dibs", "--json"], { env: r.env, encoding: "utf8" }));
			const server = `{command=${JSON.stringify(t.command)},args=${JSON.stringify(t.args)},env={DIBS_AGENT=${JSON.stringify(t.env.DIBS_AGENT)}},default_tools_approval_mode="approve"}`;
			delete r.env.CODEX_HOME;
			if (process.env.CODEX_HOME) r.env.CODEX_HOME = process.env.CODEX_HOME;
			return ["codex", "exec", "--json", "--ephemeral", "--ignore-user-config", "-m", "gpt-6-luna", "-c", 'model_reasoning_effort="low"', "-s", "workspace-write", "-c", `mcp_servers.dibs=${server}`];
		},
	},
	opencode: {
		// A private config folder keeps the user's own plugins and MCP servers out.
		env: (r) => ({ XDG_CONFIG_HOME: join(r.dir, "xdg") }),
		install: setup("opencode", ".opencode/skills/dibs/SKILL.md"),
		command: () => ["opencode", "run", "--standalone", "--auto", "--archived", "--format", "json", "-m", "openai/gpt-6-luna#low"],
	},
	cursor: {
		install: setup("cursor", ".cursor/skills/dibs/SKILL.md"),
		command: () => ["cursor-agent", "-p", "--trust", "--approve-mcps", "--force", "--output-format", "stream-json", "--model", "composer-2.5"],
	},
};

/** Tool calls in order: from the recorded MCP traffic, or from Pi's event stream, since Pi runs core in-process. */
function calls(agent: string, r: Run): Call[] {
	if (agent === "pi") {
		const events = jsonLines(text(join(r.dir, "agent.log")));
		return events.filter((e) => e.type === "tool_execution_start" && e.toolName.startsWith("todo_")).map((e) => {
			const end = events.find((x) => x.type === "tool_execution_end" && x.toolCallId === e.toolCallId);
			return { name: e.toolName, args: e.args, error: !!end?.isError, text: JSON.stringify(end?.result ?? ""), done: !!end };
		});
	}
	// One pair of files per server process: a host may start several, and request ids repeat across them.
	return readdirSync(r.dir).filter((f) => f.endsWith(".mcp-in")).flatMap((f) => {
		const replies = jsonLines(text(join(r.dir, f.replace("-in", "-out"))));
		return jsonLines(text(join(r.dir, f))).filter((m) => m.method === "tools/call").map((m) => {
			const reply = replies.find((x) => x.id === m.id && !x.method);
			return { name: m.params.name, args: m.params.arguments, error: !!(reply?.error || reply?.result?.isError), text: JSON.stringify(reply?.result ?? reply?.error ?? ""), done: !!reply };
		});
	});
}

async function test(agent: string): Promise<string[]> {
	const host = hosts[agent];
	const dir = join(root, agent), work = join(dir, "work"), bin = join(dir, "bin"), home = join(dir, "home");
	for (const d of [join(work, ".dibs"), bin, home]) mkdirSync(d, { recursive: true });
	execFileSync("git", ["init", "-q", work]);
	// `dibs` on PATH is the packed local build. It sets DIBS_HOME itself because Codex and Cursor do not pass their env to MCP servers.
	const q = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;
	const cli = `node ${q(join(pkg, "dibs/lib/cli/index.js"))}`;
	writeFileSync(join(bin, "dibs"), `#!/bin/sh
export DIBS_HOME=${q(home)}
echo "$*" >> ${q(join(dir, "cli.log"))}
[ "$1" = mcp ] || exec ${cli} "$@"
tee ${q(dir)}/$$.mcp-in | ${cli} "$@" | tee ${q(dir)}/$$.mcp-out
`);
	chmodSync(join(bin, "dibs"), 0o755);
	// The caller may itself be an agent; its markers would make dibs and the hosts misidentify themselves.
	const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DIBS_|CLAUDECODE$|CLAUDE_CODE_|CODEX_|PI_CODING_AGENT$|AI_AGENT$)/.test(k)));
	const r: Run = { dir, work, env: { ...env, PATH: `${bin}:${process.env.PATH}`, DIBS_HOME: home } };
	Object.assign(r.env, host.env?.(r));

	const failures: string[] = [];
	const ok = (pass: unknown, what: string) => { if (!pass) failures.push(what); };
	const skill = host.install(r);
	ok(readFileSync(skill, "utf8") === shippedSkill(), "installed skill is the shipped skill");
	appendFileSync(skill, `\nE2E code word: ${codeWord}\n`);

	const dibs = (...args: string[]) => execFileSync(join(bin, "dibs"), ["--json", ...args], { cwd: work, encoding: "utf8", env: { ...r.env, DIBS_SESSION: "orchestrator" } });
	const list = (): Task[] => JSON.parse(dibs("list"));
	const seed = (name: string, ...args: string[]) => { dibs("create", name, ...args); return list().find((t) => t.name === name)!.id; };
	const alpha = seed("alpha");
	const remote = seed("remote");
	const blocked = seed("blocked", "--blocked-by", seed("blocker"));
	const held = seed("held");
	dibs("start", held);
	writeFileSync(join(work, "notes.md"), "# Notes\n\n## Next\n\n## Done\n");

	const prompt = `This is an integration test of the dibs task tools (todo_*). Do each step in order, one tool call at a time. Use the todo_* tools, never the dibs shell command, and never pass force. An error in step 6 is expected: do not retry or work around it.
1. Load the "dibs" skill and note the "E2E code word" on its last line.
2. Call todo_list with open true.
3. Start task ${alpha} with todo_status, write a file alpha.txt in the current folder containing exactly: alpha done
   Then complete that task with result "alpha ok".
4. Create a task named "beta" with description "made by e2e" and blocked_by ["${remote}"]. Then use todo_edit to rename it to "beta renamed".
5. Call todo_link_add for task ${alpha} with file notes.md and heading Next. Call todo_link for task ${alpha}, then pass the dibs:// URL it returns to todo_link_resolve.
6. Try to start task ${blocked} with todo_status, once. Then try to start task ${held} with todo_status, once.
7. Call todo_wait with ids ["${remote}"] and timeout_seconds 120. Someone else completes that task while you wait.
8. Start the "beta renamed" task with todo_status and leave it started.
Finish by replying with only the code word.`;

	const argv = host.command(r);
	const log = join(dir, "agent.log");
	const code = await new Promise<number | string>((done) => {
		const child = spawn(argv[0], [...argv.slice(1), prompt], { cwd: work, env: r.env, stdio: ["ignore", "pipe", "pipe"], detached: true });
		child.stdout.on("data", (d) => appendFileSync(log, d));
		child.stderr.on("data", (d) => appendFileSync(join(dir, "agent.err"), d));
		let released = false;
		const poll = setInterval(() => {
			if (released || !calls(agent, r).some((c) => c.name === "todo_wait")) return;
			released = true;
			setTimeout(() => dibs("complete", remote, "--result", "remote ok"), 2000); // long enough that the wait is really blocking
		}, 500);
		const stop = (result: number | string) => { clearInterval(poll); clearTimeout(timer); done(result); };
		const timer = setTimeout(() => { try { process.kill(-child.pid!, "SIGKILL"); } catch {} stop(`timed out after ${timeoutMs / 60_000} min`); }, timeoutMs);
		child.on("error", (e) => stop(e.message));
		child.on("close", (c) => stop(c ?? "killed"));
	});
	ok(code === 0, `agent exits 0 (got ${code})`);

	const made = calls(agent, r);
	writeFileSync(join(dir, "calls.json"), JSON.stringify(made, null, 2));
	const good = (name: string, args: (a: any) => unknown = () => true) => made.some((c) => c.name === name && c.done && !c.error && args(c.args));
	const refused = (id: string) => { const c = made.filter((c) => c.name === "todo_status" && c.args.id === id); return c.length > 0 && c.every((x) => x.done && x.error); };
	const tasks = list();
	const task = (id: string) => tasks.find((t) => t.id === id);
	const beta = tasks.find((t) => t.name === "beta renamed");
	const status = (id: string | undefined, s: string) => good("todo_status", (a) => a.id === id && a.status === s);

	ok(text(log).split(codeWord).length > 1, "the installed skill loads");
	ok(good("todo_list", (a) => a.open === true), "todo_list succeeds");
	ok(status(alpha, "started") && status(alpha, "completed"), "todo_status starts and completes alpha");
	ok(text(join(work, "alpha.txt")).trim() === "alpha done", "alpha.txt is written");
	ok(task(alpha)?.completed && task(alpha)?.result === "alpha ok", "alpha is completed with its result");
	ok(task(alpha)?.completed_by === agent, `alpha is completed by ${agent} (got ${task(alpha)?.completed_by})`);
	ok(good("todo_create") && beta?.description === "made by e2e" && beta.blocked_by?.includes(remote), "todo_create stores description and blocker");
	ok(beta?.created_by === agent, `beta is created by ${agent} (got ${beta?.created_by})`);
	ok(good("todo_edit"), "todo_edit renames beta");
	ok(good("todo_link_add") && new RegExp(`## Next\\n+[^#]*\\]\\(dibs://[^/]+/${alpha}\\)`).test(text(join(work, "notes.md"))), "todo_link_add writes the link under Next");
	ok(good("todo_link") && made.some((c) => c.name === "todo_link_resolve" && !c.error && c.args.url.endsWith(`/${alpha}`) && c.text.includes("alpha ok")), "todo_link round-trips through todo_link_resolve");
	ok(refused(blocked) && !task(blocked)?.started_at, "a blocked task is refused");
	ok(refused(held) && task(held)?.claimed_by?.startsWith("cli:orchestrator"), "a task claimed by another session is refused");
	ok(made.some((c) => c.name === "todo_wait" && c.done && !c.error && c.text.includes("remote ok")), "todo_wait returns once another process completes the task");
	ok(status(beta?.id, "started") && beta?.started_at, "beta starts once unblocked");
	ok(!made.some((c) => c.args?.force), "force is never used");
	if (agent === "claude-code") ok(text(join(dir, "cli.log")).includes("prime --hook-json"), "the SessionStart hook runs dibs prime");
	return failures;
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(hosts);
for (const n of names) if (!Object.hasOwn(hosts, n)) { console.error(`unknown agent: ${n}; use ${Object.keys(hosts).join(", ")}`); process.exit(2); }

for (const d of ["packages/dibs", "plugins/pi"]) execFileSync("pnpm", ["pack", "--pack-destination", tgz], { cwd: join(repo, d), stdio: "pipe" }); // packing rewrites workspace:*, so Pi gets this core
execFileSync("npm", ["i", "--silent", "--prefix", join(root, "pkg"), ...tarballs()], { stdio: "pipe" });

const results = await Promise.all(names.map(async (n) => {
	const failures = await test(n).catch((e) => [String(e.stderr || e.message || e)]);
	console.log([`${failures.length ? "FAIL" : "ok  "} ${n}`, ...failures.map((f) => `       ${f}`)].join("\n"));
	return failures.length;
}));
if (results.some(Boolean)) { console.error(`logs kept: ${root}`); process.exit(1); }
if (process.env.KEEP) console.log(`logs kept: ${root}`); else rmSync(root, { recursive: true, force: true });
