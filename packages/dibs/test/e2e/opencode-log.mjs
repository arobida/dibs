// Prints one opencode agent's messages and tool calls in the line shape of run-scenario.sh's tool logs.
// Usage: node opencode-log.mjs <work dir> <agent name> <prompts.log>
// The TUI never tells us its session id, so the session is found by folder and by the agent's first prompt.
import { execFileSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [dir, name, promptsLog] = process.argv.slice(2);
const tmp = mkdtempSync(join(tmpdir(), "opencode-log-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));
const fail = (why) => { console.error(`opencode-log: ${why}`); process.exit(1); };
// Output goes through a file: a CLI that exits before a pipe drains would cut a long export short.
function session(...args) {
	const out = join(tmp, "out.json"), fd = openSync(out, "w");
	try { execFileSync("opencode", ["session", ...args], { cwd: dir, stdio: ["ignore", fd, "inherit"], timeout: 60_000 }); } finally { closeSync(fd); }
	return JSON.parse(readFileSync(out, "utf8"));
}

const prompt = readFileSync(promptsLog, "utf8").split("\n").map((l) => l.match(/^\S+ (\w+): (.*)$/)).find((m) => m?.[1] === name)?.[2];
if (!prompt) fail(`no prompt for ${name}`);
const main = session("list", "--format", "json").filter((s) => s.directory === dir).map((s) => session("export", s.id))
	.find((s) => s.messages.find((m) => m.type === "user")?.text.split("\n")[0] === prompt);
if (!main) fail(`no session for ${name}`);

const rows = [];
let calls = 0;
const add = (time, text) => rows.push({ time, text: `${new Date(time).toISOString()} ${text.replaceAll("\n", " ")}`.slice(0, 1000) });
const call = (time, tool, input) => { calls++; add(time, `assistant tool ${tool.replace(/^dibs[._]/, "")} ${JSON.stringify(input)}`); };
function read(s) {
	for (const m of s.messages) {
		if (m.type === "user") add(m.time.created, `user ${m.text}`);
		for (const p of m.content ?? []) {
			if (p.type === "text") add(m.time.created, `assistant ${p.text}`);
			if (p.type !== "tool") continue;
			const { input, metadata, content, error } = p.state, t = p.time.created;
			call(t, p.name, input);
			// opencode runs MCP tools from code in `execute` and records the calls that ran.
			if (p.name === "execute" && p.state.status === "completed" && !Array.isArray(metadata?.toolCalls)) fail("an execute call has no metadata.toolCalls: the export format changed");
			for (const c of metadata?.toolCalls ?? []) call(t, c.tool, c.input);
			add(t, `toolResult ${JSON.stringify(content ?? error ?? "")}`);
			if (p.name === "subagent" && metadata?.sessionID) read(session("export", metadata.sessionID));
		}
	}
}
read(main);
if (!calls) fail(`no tool calls in the session of ${name}`);
for (const r of rows.sort((a, b) => a.time - b.time)) console.log(r.text);
