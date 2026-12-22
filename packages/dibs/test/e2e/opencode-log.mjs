// Prints one opencode agent's messages and tool calls in the line shape of run-scenario.sh's tool logs.
// Usage: node opencode-log.mjs <work dir> <agent name> <prompts.log>   (env OPENCODE_DB overrides the database path)
// The TUI never tells us its session id, so the session is found by folder and by the agent's first prompt.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { DatabaseSync } from "node:sqlite";

const [dir, name, promptsLog] = process.argv.slice(2);
const db = new DatabaseSync(process.env.OPENCODE_DB ?? `${process.env.XDG_DATA_HOME ?? `${homedir()}/.local/share`}/opencode/opencode.db`, { readOnly: true });
const prompt = readFileSync(promptsLog, "utf8").split("\n").map((l) => l.match(/^\S+ (\w+): (.*)$/)).find((m) => m?.[1] === name)?.[2];
const firstLine = db.prepare("select json_extract(data,'$.text') as text from session_message where session_id=? and type='user' order by seq limit 1");
const main = prompt && db.prepare("select id from session_v2 where directory=? and parent_id is null order by time_created desc").all(dir)
	.find(({ id }) => firstLine.get(id)?.text?.split("\n")[0] === prompt);
if (!main) process.exit(1);

// The agent's own session plus every subagent session below it.
const ids = db.prepare("with recursive s(id) as (select ? union select c.id from session_v2 c join s on c.parent_id=s.id) select id from s").all(main.id);
const rows = [];
const add = (time, text) => rows.push({ time, text: `${new Date(time).toISOString()} ${text.replaceAll("\n", " ")}`.slice(0, 300) });
for (const { id } of ids) {
	for (const m of db.prepare("select time_created as t, data from session_message where session_id=? and type='user' order by seq").all(id)) add(m.t, `user ${JSON.parse(m.data).text ?? ""}`);
	for (const p of db.prepare("select time_created as t, data from session_part where session_id=? order by time_created, ordinal").all(id)) {
		const d = JSON.parse(p.data);
		if (d.type === "text") add(p.t, `assistant ${d.text}`);
		if (d.type !== "tool") continue;
		add(p.t, `assistant tool ${d.name.replace(/^dibs_/, "")} ${JSON.stringify(d.state?.input)}`);
		// opencode runs MCP tools from code in `execute`; list each call too, with keys quoted as in JSON, so checks match.
		if (d.name === "execute") for (const c of (d.state?.input?.code ?? "").matchAll(/(?:\.|\[["'])(todo_\w+)(?:["']\])?\(([^]*?)\)\s*(?=[;,\n}\]]|$)/g))
			add(p.t, `assistant tool ${c[1]} ${c[2].replace(/([{,]\s*)["']?(\w+)["']?\s*:\s*/g, '$1"$2":')}`);
		add(p.t, `toolResult ${JSON.stringify(d.state?.content ?? d.state?.error ?? "")}`);
	}
}
for (const r of rows.sort((a, b) => a.time - b.time)) console.log(r.text);
