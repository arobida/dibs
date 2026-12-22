#!/usr/bin/env node
/**
 * The `dibs` command-line interface. Run `dibs --help` for usage.
 * @module
 */
import { doctor, doctorText } from "../core/doctor.ts";
import { agentChecks, agentHosts, agentSetupInstruction, detectAgent } from "../core/agent-verification.ts";
import { initAgent, removeAgent } from "../core/init-agent.ts";
import { initConnection } from "../core/init-connection.ts";
import { initAdapter } from "../core/init-adapter.ts";
import { demo, demoText, offerDemo } from "../core/demo.ts";
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkName } from "../core/todo.ts";
import { home } from "../core/util.ts";
import { dibsHome, findRoot, globalHomeReady, initStore, link, migrate, projectRoot, resolveLink, setScope, openStore, settings, version } from "../core/store.ts";
import { mergeDexTasks, readDexTasks } from "../core/imports/dex.ts";
import { agentName, cliOwner, ghUser } from "../core/identity.ts";
import { completeTask, createBlockers, createTask, editTask, exportTodos, importTodos, listTasks, readyTasks, releaseTask, runFile, splitIds, startTask, waitTasks } from "../core/tasks.ts";
import { formatResult, taskLine } from "../core/format.ts";
import { syncAll } from "../core/adapters/sync-all.ts";
import type { Ctx } from "../core/ctx.ts";
import { prime, primeHookJson } from "../core/prime.ts";
import { panel, panelText, views, type View } from "../core/panel.ts";
import { commandHelp, commands, rootHelp } from "./help.ts";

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

const cliClaim = cliOwner();

const globalFlags = new Set(["install-agent", "yes", "list", "demo", "agents", "dir", "connect", "agent", "adapter", "from", "global", "json", "help", "version", "query", "description", "parent", "blocked-by", "human", "name", "result", "mine", "force", "timeout", "dry-run", "remove", "stdin", "id", "target", "idempotency-key", "hook-json", "open"]);

const commandFlags: Record<string, Set<string>> = {
	list: new Set(["query", "open", "human", "json", "global", "agent"]),
	ready: new Set(["human", "json", "global", "agent"]),
	create: new Set(["name", "description", "parent", "blocked-by", "human", "idempotency-key", "json", "global", "agent"]),
	start: new Set(["id", "force", "json", "global", "agent"]),
	complete: new Set(["id", "result", "force", "json", "global", "agent"]),
	release: new Set(["id", "yes", "json", "global", "agent"]),
	edit: new Set(["id", "name", "description", "blocked-by", "human", "json", "global", "agent"]),
	init: new Set(["yes", "from", "adapter", "connect", "install-agent", "demo", "dry-run", "json", "global", "agent"]),
	setup: new Set(["list", "remove", "yes", "dry-run", "json", "global", "agent"]),
	import: new Set(["stdin", "json", "global", "agent"]),
	export: new Set(["json", "global", "agent"]),
	demo: new Set(["agents", "dir", "dry-run", "json", "global", "agent"]),
	doctor: new Set(["json", "global", "agent"]),
	sync: new Set(["dry-run", "json", "global", "agent"]),
	link: new Set(["id", "json", "global", "agent"]),
	resolve: new Set(["target", "json", "global", "agent"]),
	prime: new Set(["hook-json", "global", "agent"]),
	panel: new Set(["mine", "json", "global", "agent"]),
	wait: new Set(["id", "timeout", "json", "global", "agent"]),
	mcp: new Set(["agent"]),
	scope: new Set(["target", "yes", "dry-run", "json", "global", "agent"]),
	migrate: new Set(["target", "yes", "dry-run", "json", "global", "agent"]),
	task: new Set([...globalFlags]),
};

const taskAliases = new Set(["list", "ready", "create", "start", "complete", "edit", "wait"]);

try {
	const { values: v, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			"install-agent": { type: "boolean" }, yes: { type: "boolean", short: "y" }, list: { type: "boolean" }, demo: { type: "boolean" },
			agents: { type: "string" }, dir: { type: "string" }, connect: { type: "boolean" }, agent: { type: "string" }, adapter: { type: "string" }, from: { type: "string" },
			global: { type: "boolean" }, json: { type: "boolean" }, help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" },
			query: { type: "string" }, description: { type: "string" }, parent: { type: "string" }, "blocked-by": { type: "string" }, human: { type: "string" },
			name: { type: "string" }, result: { type: "string" }, mine: { type: "string" }, force: { type: "boolean" }, timeout: { type: "string" },
			"dry-run": { type: "boolean" }, stdin: { type: "boolean" }, id: { type: "string" }, target: { type: "string" }, "idempotency-key": { type: "string" }, remove: { type: "boolean" }, "hook-json": { type: "boolean" }, open: { type: "boolean" }, http: { type: "boolean" },
		},
	});
	if (v.version) { console.log(version); process.exit(0); }

	let [cmd, arg, ...rest] = positionals;
	if (cmd === "task") {
		if (!arg || v.help) { console.log(commandHelp("task")); process.exit(0); }
		if (!taskAliases.has(arg)) throw new Error(`Unknown task command: ${arg}. Use: ${[...taskAliases].join(", ")}`);
		cmd = arg;
		arg = rest[0];
		rest = rest.slice(1);
	}

	if (!cmd) { console.log(rootHelp()); process.exit(0); }
	if (v.help) {
		const text = commandHelp(cmd);
		if (!text) throw new Error(`Unknown command: ${cmd}. See: dibs --help`);
		console.log(text);
		process.exit(0);
	}
	if (!(commands as readonly string[]).includes(cmd) && cmd !== "task") throw new Error(`Unknown command: ${cmd}. See: dibs --help`);

	const allowed = commandFlags[cmd] ?? new Set<string>();
	for (const key of Object.keys(v)) {
		if (v[key as keyof typeof v] === undefined) continue;
		if (key === "help" || key === "version") continue;
		if (!allowed.has(key) && globalFlags.has(key)) throw new Error(`Unknown flag for ${cmd}: --${key}\n  See: dibs ${cmd} --help`);
	}

	const agent = detectAgent(v.agent);
	const needArg = (label: string, example: string, hint?: string) => {
		const value = label === "id" ? (v.id ?? arg) : label === "target" ? (v.target ?? arg) : label === "name" ? (v.name ?? arg) : arg;
		if (value !== undefined && value !== "") return value;
		throw new Error(`${cmd} needs ${label === "id" ? "a task id" : label === "name" ? "a name" : label === "target" ? "a target" : "an argument"}.\n  ${example}${hint ? `\n  ${hint}` : ""}`);
	};
	const out = (s: string) => console.log(s);
	const requireYes = (example: string) => {
		if (v["dry-run"] || v.yes) return;
		throw new Error(`${cmd} needs --yes to apply changes (or --dry-run to preview).\n  ${example}`);
	};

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
				for (const r of rows) console.log(`${r.configured ? "[configured]" : "[not set up]"} ${r.agent}  (dibs setup ${r.agent} --yes)`);
			}
			process.exit(0);
		}
		const target = detectAgent(arg ?? v.agent);
		if (v.remove) {
			if (!v["dry-run"]) requireYes(`dibs setup ${target} --remove --yes`);
			const removal = await removeAgent({ ...ctx, cwd: projectRoot(ctx.cwd) }, target!, { dryRun: !!v["dry-run"] });
			out(v.json ? JSON.stringify({ action: "setup-remove", agent: target, dry_run: !!v["dry-run"], ...removal }) : removal.message);
			process.exit(removal.status === "error" ? 1 : 0);
		}
		if (v["dry-run"]) {
			const preview = { action: "setup", agent: target, dry_run: true, next: `dibs setup ${target} --yes` };
			out(v.json ? JSON.stringify(preview) : `Would configure agent ${target}.\n  dibs setup ${target} --yes`);
			process.exit(0);
		}
		requireYes(`dibs setup ${target} --yes`);
		const globalExisted = globalHomeReady();
		const file = initStore(ctx, !!v.global);
		const globalHome = { dir: dibsHome(), created: !globalExisted && globalHomeReady() };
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
		if (v["dry-run"]) {
			const preview = {
				action: "init",
				dry_run: true,
				from: v.from ?? null,
				adapter: v.adapter ?? null,
				connect: !!v.connect,
				install_agent: !!v["install-agent"],
				demo: !!v.demo,
				agent: agent ?? null,
			};
			out(v.json ? JSON.stringify(preview) : `Would initialize store${v.from ? " from dex" : ""}${v.adapter ? `; adapter ${v.adapter}` : ""}${v["install-agent"] ? `; install agent ${agent}` : ""}${v.demo ? "; run demo" : ""}.\n  dibs init -y`);
			process.exit(0);
		}
		const fromDex = v.from === "dex";
		const imported = fromDex ? await readDexTasks(ctx) : [];
		const globalExisted = globalHomeReady();
		const file = initStore(ctx, !!v.global);
		const globalHome = { dir: dibsHome(), created: !globalExisted && globalHomeReady() };
		const trusted = settings({ ...ctx, trusted: () => true }, !!v.global);
		const added = fromDex ? await mergeDexTasks(file, imported, trusted.base) : 0;
		const interactive = !v.yes && !v.json && !!process.stdin.isTTY && !!process.stdout.isTTY;
		const adapterChoice = v.adapter ?? (v.yes && trusted.adapters.things?.sync === undefined ? "none" : undefined);
		const adapter = await initAdapter(trusted, adapterChoice, interactive);
		// Re-read: initAdapter may have just written adapters.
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
		if (v["dry-run"]) {
			const dir = v.dir ? resolve(cwd, home(v.dir)) : "(default temp dir)";
			const preview = { action: "demo", dry_run: true, agents: v.agents === "3" ? 3 : 1, dir };
			out(v.json ? JSON.stringify(preview) : `Would set up demo with ${preview.agents} agent(s) in ${dir}.\n  dibs demo --agents ${preview.agents}${v.dir ? ` --dir ${v.dir}` : ""}`);
			process.exit(0);
		}
		const r = await demo({ dir: v.dir && resolve(cwd, home(v.dir)), agents: v.agents === "3" ? 3 : 1 });
		console.log(v.json ? JSON.stringify(r) : demoText(r));
		process.exit(0);
	}
	if (cmd === "doctor") {
		const report = doctor(ctx, !!v.global, agent);
		console.log(v.json ? JSON.stringify(report) : doctorText(report));
		process.exit(report.ok ? 0 : 1);
	}
	if (cmd === "mcp") await (await import("./mcp.ts")).serveMcp(ctx, v.http ? { port: Number(arg ?? 7531) } : {});
	else if (cmd === "link") {
		const id = needArg("id", "dibs link <id>", "List ids: dibs ready --json");
		const text = link(ctx, id);
		out(v.json ? JSON.stringify({ action: "link", id, link: text }) : text);
	}
	else if (cmd === "resolve") {
		const url = needArg("target", "dibs resolve <url>");
		const text = resolveLink(url, ctx);
		out(v.json ? JSON.stringify({ action: "resolve", url, text }) : text);
	}
	else if (cmd === "scope") {
		const scope = needArg("target", "dibs scope project|global --yes");
		if (scope !== "project" && scope !== "global") throw new Error(`Invalid scope: ${scope} (use project or global)`);
		if (v["dry-run"]) out(v.json ? JSON.stringify({ action: "scope", target: scope, dry_run: true, message: await setScope(ctx, scope, { dryRun: true }) }) : await setScope(ctx, scope, { dryRun: true }));
		else {
			requireYes(`dibs scope ${scope} --yes`);
			const message = await setScope(ctx, scope);
			out(v.json ? JSON.stringify({ action: "scope", target: scope, message }) : message);
		}
	}
	else if (cmd === "migrate") {
		const target = needArg("target", "dibs migrate .dibs|.agents/dibs --yes");
		if (target !== ".dibs" && target !== ".agents/dibs") throw new Error(`migrate target must be .dibs or .agents/dibs\n  dibs migrate .agents/dibs --yes`);
		if (v["dry-run"]) out(v.json ? JSON.stringify({ action: "migrate", target, dry_run: true, message: await migrate(ctx, target, { dryRun: true }) }) : await migrate(ctx, target, { dryRun: true }));
		else {
			requireYes(`dibs migrate ${target} --yes`);
			const message = await migrate(ctx, target);
			out(v.json ? JSON.stringify({ action: "migrate", target, message }) : message);
		}
	}
	else if (cmd === "prime") {
		const text = prime(ctx, v.global);
		if (text) out(v["hook-json"] ? primeHookJson(text) : text);
	}
	else if (cmd === "panel") {
		const view = (arg ?? "project") as View;
		if (!views.includes(view)) throw new Error(`panel view must be one of ${views.join(", ")}`);
		const tasks = JSON.parse(await runFile(openStore(ctx, { global: v.global }).file, ["list"]));
		const p = panel(tasks, view, new Set(v.mine?.split(",").filter(Boolean)));
		out(v.json ? JSON.stringify(p) : panelText(p, process.stdout.columns || Number(process.env.COLUMNS) || undefined));
	}
	else if (cmd === "wait") {
		const ids = [v.id, arg, ...rest].filter((x): x is string => !!x);
		if (!ids.length) throw new Error(`wait needs a task id.\n  dibs wait <id>\n  List ids: dibs ready --json`);
		const secs = v.timeout === undefined ? 600 : Number(v.timeout);
		if (!(secs >= 0)) throw new Error("--timeout needs a number of seconds");
		if (secs > 2147483) throw new Error("--timeout must be at most 2147483 seconds");
		const r = await waitTasks(openStore(ctx, { global: v.global }).file, ids, { timeoutMs: secs * 1000 });
		if (v.json) out(JSON.stringify(r));
		else { for (const t of r.done) out(`[x] ${t.id} ${t.name} — ${t.result ?? "Completed"}`); if (r.open.length) out(`still open: ${r.open.join(", ")}`); }
		if (r.open.length) process.exit(2);
	}
	else if (cmd === "sync") {
		const { file, settings: s } = openStore(ctx, { global: v.global });
		if (v["dry-run"]) {
			const names = Object.entries(s.adapters ?? {}).filter(([, a]) => (a as { sync?: boolean })?.sync).map(([name]) => name);
			const preview = { action: "sync", dry_run: true, adapters: names };
			out(v.json ? JSON.stringify(preview) : names.length ? `Would sync: ${names.join(", ")}` : "Would sync: no adapters enabled");
			process.exit(0);
		}
		const res = await syncAll(ctx, s, file);
		if (v.json) out(JSON.stringify({ action: "sync", results: res }));
		else {
			for (const r of res) (r.error ? console.error : out)(r.error ? `${r.name}: sync failed: ${(r.error as Error).message ?? r.error}` : r.skipped ? `${r.name}: skipped, another process is syncing` : `${r.name}: synced`);
			if (!res.length) out("no adapters enabled");
		}
		if (res.some((r) => r.error)) process.exit(1);
	}
	else {
		const file = () => openStore(ctx, { global: v.global }).file;
		const who = v.human === "me" ? await ghUser(ctx) ?? (() => { throw new Error("Cannot resolve --human me: set DIBS_USER or git config github.user"); })() : v.human;
		const json = !!v.json;
		if (cmd === "list" || cmd === "ready") {
			const filter = { query: cmd === "list" && v.query !== undefined ? [v.query] : [], human: who };
			const tasks = (cmd === "list" ? listTasks : readyTasks)(file(), filter);
			const shown = v.open ? tasks.filter((t) => !t.completed) : tasks;
			out(json ? JSON.stringify(shown) : shown.map(taskLine).join("\n"));
		}
		else if (cmd === "create") {
			const name = needArg("name", `dibs create --name "<name>"`, `Or: dibs create "<name>"`);
			checkName(name);
			out(formatResult(await createTask(file(), { name, description: v.description, parent: v.parent, blockedBy: createBlockers(v["blocked-by"]), createdBy: agentName(), claim: cliClaim, human: who, idempotencyKey: v["idempotency-key"] }), json));
		}
		else if (cmd === "edit") {
			if (!v.name && v.description === undefined && v["blocked-by"] === undefined && v.human === undefined) throw new Error("edit needs --name, --description, --blocked-by or --human\n  List ids: dibs list --json");
			const id = needArg("id", "dibs edit <id> --name <n>", "List ids: dibs list --json");
			out(formatResult(await editTask(file(), id, { name: v.name, description: v.description, human: who, blockedBy: v["blocked-by"] === undefined ? undefined : splitIds(v["blocked-by"]) ?? [] }), json));
		}
		else if (cmd === "start") out(formatResult(await startTask(file(), needArg("id", "dibs start <id>", "List ids: dibs ready --json"), { claim: cliClaim, force: !!v.force }), json));
		else if (cmd === "complete") out(formatResult(await completeTask(file(), needArg("id", "dibs complete <id> --result <r>", "List ids: dibs list --json"), { claim: cliClaim, force: !!v.force, result: v.result || "Completed", completedBy: agentName() }), json));
		else if (cmd === "release") {
			const id = needArg("id", "dibs release <id> --yes", "List ids: dibs list --json");
			if (!v.yes) throw new Error(`release needs --yes to clear the claim.\n  dibs release ${id} --yes`);
			out(formatResult(await releaseTask(file(), id), json));
		}
		else if (cmd === "import") {
			let text: string;
			if (v.stdin || arg === "-") text = readFileSync(0, "utf8");
			else {
				if (!arg) throw new Error(`import needs a file path.\n  dibs import <file>\n  Or: dibs import --stdin`);
				text = readFileSync(resolve(cwd, home(arg)), "utf8");
			}
			const message = `Imported ${await importTodos(file(), text)} tasks`;
			out(json ? JSON.stringify({ action: "imported", message }) : message);
		}
		else if (cmd === "export") {
			const { text, skipped, dropped, unknown } = exportTodos(file()), count = text.split("\n").filter(Boolean).length;
			if (arg) {
				const path = resolve(cwd, home(arg));
				try { writeFileSync(path, text, { flag: "wx" }); } // wx: never overwrite
				catch (error: any) {
					if (error?.code === "EEXIST") throw new Error(`${arg} already exists; export refuses to overwrite.\n  dibs export                  # stdout\n  dibs export out-2.txt`);
					throw error;
				}
				if (json) out(JSON.stringify({ action: "exported", file: path, count, skipped, dropped, unknown }));
				else out(`Exported ${count} tasks to ${arg}`);
			} else if (json) out(JSON.stringify({ action: "exported", file: null, count, skipped, dropped, unknown, text }));
			else process.stdout.write(text);
			if (skipped.length) console.error(`Not exported (todo.txt would misread these names):\n${skipped.join("\n")}`);
			if (dropped.length) console.error(`Dropped links to tasks not in the export:\n${dropped.join("\n")}`);
			if (unknown.length) console.error(`Left out fields this dibs does not know:\n${unknown.join("\n")}`);
		}
		else throw new Error(`Unknown command: ${cmd}. See: dibs --help`);
	}
} catch (e: any) {
	let msg: string = e.message ?? String(e);
	if (e.code === "ERR_PARSE_ARGS_UNKNOWN_OPTION") {
		const flag = /'(-[^']*)'/.exec(msg)?.[1] ?? "", sub = process.argv.slice(2).find((a) => !a.startsWith("-"));
		msg = `Unknown flag: ${flag}\n  See: dibs ${sub ? `${sub} ` : ""}--help`;
	}
	if (process.argv.includes("--json")) console.log(JSON.stringify({ error: msg }));
	else console.error(msg.startsWith("Task not found:") ? `${msg}\n  List ids: dibs list --json` : msg);
	process.exit(1);
}
