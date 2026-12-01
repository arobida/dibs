#!/usr/bin/env node
/**
 * The `dibs` command-line interface. Run `dibs --help` for usage.
 * @module
 */
import { doctor, doctorText } from "../core/doctor.ts";
import { agentChecks, agentHosts, agentSetupInstruction, detectAgent } from "../core/agent-verification.ts";
import { initAgent } from "../core/init-agent.ts";
import { initConnection } from "../core/init-connection.ts";
import { initAdapter } from "../core/init-adapter.ts";
import { demo, demoText, offerDemo } from "../core/demo.ts";
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkName } from "../core/todo.ts";
import { home } from "../core/util.ts";
import { dibsHome, findRoot, globalHomeReady, initStore, link, migrate, projectRoot, resolveLink, setScope, settings, storeFile, version } from "../core/store.ts";
import { mergeDexTasks, readDexTasks } from "../core/imports/dex.ts";
import { agentName, ghUser } from "../core/identity.ts";
import { runFile, waitTasks } from "../core/tasks.ts";
import { syncAll } from "../core/adapters/sync-all.ts";
import type { Ctx } from "../core/ctx.ts";
import { panel, panelText, views, type View } from "../core/panel.ts";

const usage = `usage: dibs [--global] [--json] [--agent pi|claude-code|codex|opencode|cursor] <command>
  list [--query q] [--human u|me] | ready [--human u|me]
  create <name> [--description d] [--parent id] [--blocked-by a,b] [--human u]
  start <id> [--force] | complete <id> [--result r] [--force]
  edit <id> [--name n] [--description d] [--blocked-by a,b] [--human u ("" clears)]
  init [-y|--yes] [--from dex] [--adapter things|none] [--connect] [--install-agent] [--demo]   initialize an empty project store or copy Dex tasks once
  setup [pi|claude-code|codex|opencode|cursor] [--list]   list or configure a coding agent integration
  import <file> | export [file]
  demo [--agents 1|3] [--dir path]   set up the I ❤️‍🔥 DIBS demo in a throwaway folder
  doctor                    verify installation without writes or external contacts
  sync                      sync enabled adapters (things)
  link <id> | resolve <url>
  panel [current|project|completed] [--mine a,b]   task panel text (--json: rows)
  wait <id...> [--timeout s]   block until tasks complete (exit 2 if still open)
  mcp                       serve the task tools over MCP (stdio)
  scope project|global | migrate .dibs|.agents/dibs
  -v, --version | -h, --help
env: DIBS_AGENT names the creator; DIBS_USER sets your GitHub user; DIBS_TRUST=1 trusts cwd; DIBS_SESSION overrides the session id`;

const cwd = process.cwd();
const ctx: Ctx = {
	cwd,
	trusted: () => process.env.DIBS_TRUST === "1" || !!findRoot(cwd),
	sessionId: () => process.env.DIBS_SESSION ?? cwd, // one temp store per folder: every CLI call has a new parent process
	exec: (cmd, args, opts) => new Promise((ok) => execFile(cmd, args, { cwd: opts?.cwd ?? cwd, signal: opts?.signal, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
		if (!err) ok({ stdout, stderr, code: 0 });
		else if (typeof err.code === "string") ok({ stdout: "", stderr: err.message, code: 127 }); // could not start (ENOENT, ...)
		else ok({ stdout, stderr, code: err.code ?? 1 });
	})),
};

const cliClaim = `cli:${process.env.DIBS_SESSION ?? agentName()}`;
try {
	const { values: v, positionals: [cmd, arg, ...rest] } = parseArgs({
		allowPositionals: true,
		options: { "install-agent": { type: "boolean" }, yes: { type: "boolean", short: "y" }, list: { type: "boolean" }, demo: { type: "boolean" }, agents: { type: "string" }, dir: { type: "string" }, connect: { type: "boolean" }, agent: { type: "string" }, adapter: { type: "string" }, from: { type: "string" }, global: { type: "boolean" }, json: { type: "boolean" }, help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" }, query: { type: "string" }, description: { type: "string" }, parent: { type: "string" }, "blocked-by": { type: "string" }, human: { type: "string" }, name: { type: "string" }, result: { type: "string" }, mine: { type: "string" }, force: { type: "boolean" }, timeout: { type: "string" } },
	});
	if (v.version) { console.log(version); process.exit(0); }
	if (v.help || !cmd) { console.log(usage); process.exit(0); }
	const agent = detectAgent(v.agent);
	if (cmd === "setup") {
		if (v.list || (!arg && !v.agent)) {
			const root = projectRoot(ctx.cwd);
			const rows = agentHosts.map((host) => {
				const checks = agentChecks(root, host).filter((c) => c.name === "agent-config");
				const configured = checks.some((c) => /(?:present:|configured in)/.test(c.message));
				return { agent: host, configured, checks };
			});
			if (v.json) console.log(JSON.stringify({ agents: rows }));
			else {
				for (const r of rows) console.log(`${r.configured ? "[configured]" : "[not set up]"} ${r.agent}  (dibs setup ${r.agent})`);
			}
			process.exit(0);
		}
		const target = detectAgent(arg ?? v.agent);
		const globalExisted = globalHomeReady();
		const file = initStore(ctx, !!v.global);
		const globalHome = { dir: dibsHome(), created: !globalExisted };
		const agentSetup = await initAgent({ ...ctx, cwd: projectRoot(ctx.cwd) }, target, { consent: true, interactive: false });
		const verification = doctor({ ...ctx, trusted: () => true }, !!v.global, target);
		if (v.json) console.log(JSON.stringify({ file, globalHome, agent: target, agentSetup, doctor: verification }));
		else {
			if (globalHome.created) console.log(`Created global dibs directory: ${globalHome.dir}`);
			console.log(agentSetup.message);
			if (agentSetup.changedPaths.length) console.log(`Files: ${agentSetup.changedPaths.join(", ")}`);
			console.log(doctorText(verification));
		}
		process.exit(verification.ok && agentSetup.status !== "error" ? 0 : 1);
	}
	if (cmd === "init") {
		if (v.from !== undefined && v.from !== "dex") throw new Error("Unsupported init source; use --from=dex");
		if (v.adapter !== undefined && v.adapter !== "things" && v.adapter !== "none") throw new Error("Unsupported init adapter; use --adapter things or --adapter none");
		if (v["install-agent"] && !agent) throw new Error("Agent host unknown; use --agent with --install-agent before initialization");
		const fromDex = v.from === "dex";
		const imported = fromDex ? await readDexTasks(ctx) : [];
		const globalExisted = globalHomeReady();
		const file = initStore(ctx, !!v.global);
		const globalHome = { dir: dibsHome(), created: !globalExisted };
		const added = fromDex ? await mergeDexTasks(file, imported, settings({ ...ctx, trusted: () => true }, !!v.global).base) : 0;
		const interactive = !v.yes && !v.json && !!process.stdin.isTTY && !!process.stdout.isTTY;
		const adapterChoice = v.adapter ?? (v.yes && settings({ ...ctx, trusted: () => true }, !!v.global).adapters.things?.sync === undefined ? "none" : undefined);
		const adapter = await initAdapter(settings({ ...ctx, trusted: () => true }, !!v.global), adapterChoice, interactive);
		const connection = await initConnection(ctx, settings({ ...ctx, trusted: () => true }, !!v.global), { consent: v.adapter === "things" || !!v.connect, interactive });
		const agentSetup = await initAgent({ ...ctx, cwd: projectRoot(ctx.cwd) }, agent, { consent: !!v["install-agent"], interactive });
		const demoRun = await offerDemo({ consent: !!v.demo, interactive });
		const verification = doctor({ ...ctx, trusted: () => true }, !!v.global, agent);
		const agentInstruction = agentSetupInstruction(agent);
		if (v.json) console.log(JSON.stringify({ file, globalHome, ...(fromDex ? { imported: added } : {}), ...adapter, connection, agentSetup, agentInstruction, ...(demoRun ? { demo: demoRun } : {}), doctor: verification, ...(!verification.ok ? { verificationError: "Storage initialization completed but verification failed; saved state was not rolled back." } : {}) }));
		else {
			if (globalHome.created) console.log(`Created global dibs directory: ${globalHome.dir}`);
			console.log(fromDex ? `Initialized ${file}; imported ${added} Dex tasks` : `Initialized ${file}`);
			if (adapter.instruction) console.log(adapter.instruction);
			console.log(connection.message);
			console.log(agentSetup.message);
			console.log(doctorText(verification));
			if (demoRun) console.log("\n" + demoText(demoRun));
			if (!verification.ok) console.error("Storage initialization completed but verification failed; saved state was not rolled back.");
		}
		process.exit(verification.ok && connection.status !== "error" && agentSetup.status !== "error" ? 0 : 1);
	}
	if (cmd === "demo") {
		if (v.agents !== undefined && v.agents !== "1" && v.agents !== "3") throw new Error("--agents must be 1 or 3");
		const r = await demo({ dir: v.dir && resolve(cwd, home(v.dir)), agents: v.agents === "3" ? 3 : 1 });
		console.log(v.json ? JSON.stringify(r) : demoText(r));
		process.exit(0);
	}
	if (cmd === "doctor") {
		const report = doctor(ctx, !!v.global, agent);
		console.log(v.json ? JSON.stringify(report) : doctorText(report));
		process.exit(report.ok ? 0 : 1);
	}
	const need = () => arg ?? (() => { throw new Error(`${cmd} needs an argument`); })();
	const out = (s: string) => console.log(s);
	if (cmd === "mcp") await (await import("./mcp.ts")).serveMcp(ctx);
	else if (cmd === "link") out(link(ctx, need()));
	else if (cmd === "resolve") out(resolveLink(need()));
	else if (cmd === "scope") out(await setScope(ctx, need()));
	else if (cmd === "migrate") out(await migrate(ctx, need()));
	else if (cmd === "panel") {
		const view = (arg ?? "project") as View;
		if (!views.includes(view)) throw new Error(`panel view must be one of ${views.join(", ")}`);
		const tasks = JSON.parse(await runFile(storeFile(ctx, settings(ctx, v.global)), ["list"]));
		const p = panel(tasks, view, new Set(v.mine?.split(",").filter(Boolean)));
		out(v.json ? JSON.stringify(p) : panelText(p));
	}
	else if (cmd === "wait") {
		const secs = v.timeout === undefined ? 600 : Number(v.timeout);
		if (!(secs >= 0)) throw new Error("--timeout needs a number of seconds");
		if (secs > 2147483) throw new Error("--timeout must be at most 2147483 seconds");
		const r = await waitTasks(storeFile(ctx, settings(ctx, v.global)), [need(), ...rest], { timeoutMs: secs * 1000 });
		if (v.json) out(JSON.stringify(r));
		else { for (const t of r.done) out(`[x] ${t.id} ${t.name} — ${t.result ?? "Completed"}`); if (r.open.length) out(`still open: ${r.open.join(", ")}`); }
		if (r.open.length) process.exit(2);
	}
	else if (cmd === "sync") {
		const s = settings(ctx, v.global), res = await syncAll(ctx, s, storeFile(ctx, s));
		for (const r of res) (r.error ? console.error : out)(r.error ? `${r.name}: sync failed: ${(r.error as Error).message ?? r.error}` : r.skipped ? `${r.name}: skipped, another process is syncing` : `${r.name}: synced`);
		if (!res.length) out("no adapters enabled");
		if (res.some((r) => r.error)) process.exit(1);
	}
	else {
		const opt = (k: string, flag = k) => v[k as "name"] === undefined ? [] : [`--${flag}`, v[k as "name"]!];
		let args: string[];
		const who = v.human === "me" ? await ghUser(ctx) ?? (() => { throw new Error("Cannot resolve --human me: set DIBS_USER or git config github.user"); })() : v.human;
		if (cmd === "list") args = ["list", ...opt("query"), ...(who === undefined ? [] : ["--human", who])];
		else if (cmd === "ready") args = ["ready", ...(who === undefined ? [] : ["--human", who])];
		else if (cmd === "create") { checkName(need()); args = ["create", arg, ...opt("description"), ...opt("parent"), ...opt("blocked-by"), "--created-by", agentName(), "--claim", cliClaim, "--human", who ?? await ghUser(ctx) ?? ""]; }
		else if (cmd === "edit") {
			if (!v.name && v.description === undefined && v["blocked-by"] === undefined && v.human === undefined) throw new Error("edit needs --name, --description, --blocked-by or --human");
			args = ["edit", need(), ...opt("name"), ...opt("description"), ...opt("blocked-by"), ...(who === undefined ? [] : ["--human", who])];
		}
		else if (cmd === "start") args = ["start", need(), "--claim", cliClaim, ...(v.force ? ["--force"] : [])];
		else if (cmd === "complete") args = ["complete", need(), "--result", v.result || "Completed", "--claim", cliClaim, "--completed-by", agentName(), ...(v.force ? ["--force"] : [])];
		else if (cmd === "import") args = ["import", readFileSync(resolve(cwd, home(need())), "utf8")];
		else if (cmd === "export") args = ["export"];
		else throw new Error(`Unknown command: ${cmd}\n${usage}`);
		const raw = await runFile(storeFile(ctx, settings(ctx, v.global)), args);
		if (cmd === "export") {
			const { text, skipped } = JSON.parse(raw);
			if (arg) writeFileSync(resolve(cwd, home(arg)), text, { flag: "wx" }); // wx: never overwrite
			else process.stdout.write(text);
			if (skipped.length) console.error(`Not exported (todo.txt would misread these names):\n${skipped.join("\n")}`);
		} else if (cmd === "list" || cmd === "ready") {
			out(v.json ? raw : JSON.parse(raw).map((t: any) => `[${t.completed ? "x" : t.started_at ? "~" : " "}] ${t.id} ${t.name}${t.human ? ` @${t.human}` : ""}`).join("\n"));
		} else out(raw);
	}
} catch (e: any) {
	console.error(e.message ?? String(e));
	process.exit(1);
}
