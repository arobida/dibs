/** Root and per-command help text for the dibs CLI. */

export const commands = [
	"list", "ready", "create", "start", "complete", "release", "edit", "init", "setup", "import", "export",
	"demo", "doctor", "sync", "link", "resolve", "panel", "prime", "wait", "mcp", "scope", "migrate", "task",
] as const;

export type Command = (typeof commands)[number];

const root = `usage: dibs [--global] [--json] [--agent pi|claude-code|codex|opencode|cursor] <command>

Commands:
  list, ready              List tasks (ready = open, unclaimed, unblocked)
  create, start, complete  Create or change task status
  release                  Clear a task's claim (needs --yes)
  edit                     Edit task fields
  init, setup, doctor      Initialize store, configure an agent, verify install
  import, export           Read or write todo.txt
  demo, sync, panel, wait  Demo folder, adapter sync, panel text, block on tasks
  prime                    Session context: workflow note plus ready tasks (--hook-json)
  link, resolve            Print or read a dibs:// link (never type or edit one by hand)
  mcp                      Serve task tools over MCP (stdio or --http)
  scope, migrate           Move store scope or project folder (.dibs|.agents/dibs)
  task <verb> …            Alias for list/ready/create/start/complete/edit/wait (MCP: todo_*)

Global: -v/--version, -h/--help, --global, --json, --agent <host>
Agents: always prefer dibs init -y or --json (non-interactive).
  Mutating setup/migrate/scope need --yes;
  preview with --dry-run. mcp does not take --global.
See: dibs <command> --help`;

const help: Record<string, string> = {
	list: `usage: dibs list [--open] [--query q] [--human u|me] [--json]

List tasks in the current store.

Examples:
  dibs list
  dibs list --query docs --json
  dibs list --open
  dibs task list --human me`,

	prime: `usage: dibs prime [--hook-json]

Print short workflow context and up to 10 ready tasks. Prints nothing in an untrusted
folder. --hook-json wraps it as Claude Code SessionStart hook output.

Examples:
  dibs prime
  dibs prime --hook-json`,

	ready: `usage: dibs ready [--human u|me] [--json]

List open, unclaimed, unblocked tasks.

Examples:
  dibs ready
  dibs ready --json
  dibs task ready --human me`,

	create: `usage: dibs create [<name>] [--name n] [--description d]
  [--parent id] [--blocked-by a,b] [--human u] [--idempotency-key k] [--json]

Create a task. Pass the name as a positional or --name.
Identical --idempotency-key returns the existing task.

Examples:
  dibs create "Ship CLI help" --description "Add Examples to --help"
  dibs create --name "Write docs" --description "…"
  dibs create --name "T" --idempotency-key build-42 --json
  dibs task create --name "T" --json`,

	start: `usage: dibs start [<id>] [--id id] [--force] [--json]

Start a task and claim it for this CLI session. Re-start under the same claim is a no-op.

Examples:
  dibs start tmpj-31cbf7
  dibs start --id tmpj-31cbf7 --json
  dibs task start --id tmpj-31cbf7
  List ids: dibs ready --json`,

	complete: `usage: dibs complete [<id>] [--id id] [--result r] [--force] [--json]

Complete a task. Re-complete without --force leaves the result unchanged.

Examples:
  dibs complete tmpj-31cbf7 --result "done"
  dibs complete --id tmpj-31cbf7 --result "done" --json
  dibs complete tmpj-31cbf7 --result "new" --force`,

	release: `usage: dibs release [<id>] [--id id] --yes [--json]

Clear a task's claim, whoever holds it. The task stays started. Requires --yes.

Examples:
  dibs release tmpj-31cbf7 --yes
  dibs release --id tmpj-31cbf7 --yes --json`,

	edit: `usage: dibs edit [<id>] [--id id] [--name n] [--description d] [--blocked-by a,b]
  [--human u] [--json]

Edit a task; --human "" clears the human. At least one field flag is required.

Examples:
  dibs edit tmpj-31cbf7 --name "Renamed"
  dibs edit --id tmpj-31cbf7 --description "more detail" --json`,

	init: `usage: dibs init [-y|--yes] [--from dex] [--adapter things|none] [--connect]
  [--install-agent] [--demo] [--dry-run] [--json]

Initialize an empty project store (or copy Dex tasks once).
Agents should always pass -y or --json so prompts are skipped.

Examples:
  dibs init -y --adapter none
  dibs init --json --adapter things --connect
  dibs init -y --install-agent --agent cursor
  dibs init -y --dry-run`,

	setup: `usage: dibs setup [pi|claude-code|codex|opencode|cursor]
  [--list] [--remove] [--yes] [--dry-run] [--json]

List agent setup status, configure one agent, or undo it with --remove.
  Mutating setup requires --yes;
  --list is the safe default.

Examples:
  dibs setup --list
  dibs setup cursor --dry-run
  dibs setup cursor --yes
  dibs setup cursor --remove --yes`,

	import: `usage: dibs import [<file>] [--stdin] [--json]

Import todo.txt from a file, from stdin (--stdin or -), or pipe from export.

Examples:
  dibs import tasks.txt
  dibs export | dibs import --stdin
  cat tasks.txt | dibs import --stdin
  dibs import -`,

	export: `usage: dibs export [file] [--json]

Write todo.txt to stdout or a new file (never overwrites).

Examples:
  dibs export
  dibs export out.txt
  dibs export | dibs import --stdin`,

	demo: `usage: dibs demo [--agents 1|3] [--dir path] [--dry-run] [--json]

Set up the I ❤️‍🔥 DIBS demo in a throwaway folder.

Examples:
  dibs demo --json
  dibs demo --agents 3 --dir /tmp/dibs-demo
  dibs demo --dry-run --dir /tmp/dibs-demo`,

	doctor: `usage: dibs doctor [--agent <host>] [--json]

Verify installation without writes or external contacts.

Examples:
  dibs doctor
  dibs doctor --agent cursor --json`,

	sync: `usage: dibs sync [--dry-run] [--json]

Sync enabled adapters (things).

Examples:
  dibs sync
  dibs sync --dry-run
  dibs sync --json`,

	link: `usage: dibs link [<id>] [--id id] [--json]

Print a Markdown dibs:// link for a task.

Examples:
  dibs link tmpj-31cbf7
  dibs link --id tmpj-31cbf7 --json`,

	resolve: `usage: dibs resolve [<url>] [--target url] [--json]

Resolve a dibs:// link (or the Markdown that link prints).

Examples:
  dibs resolve 'dibs://proj/tmpj-31cbf7'
  dibs resolve --target 'dibs://proj/tmpj-31cbf7' --json`,

	panel: `usage: dibs panel [current|project|completed] [--mine a,b] [--json]

Print task panel text (--json: rows).

Examples:
  dibs panel
  dibs panel current --mine alice --json`,

	wait: `usage: dibs wait [<id...>] [--id id] [--timeout s] [--json]

Block until tasks complete (exit 2 if still open). --json includes elapsed_seconds.

Examples:
  dibs wait tmpj-31cbf7 --timeout 30 --json
  dibs wait --id tmpj-31cbf7 --timeout 30
  dibs task wait --id tmpj-31cbf7 --json`,

	mcp: `usage: dibs mcp [--http [port]]

Serve the task tools over MCP (stdio), or Streamable HTTP on 127.0.0.1 at /mcp
with --http (default port 7531). --global is not accepted.

Examples:
  dibs mcp
  dibs mcp --http 7531`,

	scope: `usage: dibs scope [project|global] [--target project|global] [--yes] [--dry-run] [--json]

Move todos/sync between project and global scope. Requires --yes to apply; preview with --dry-run.

Examples:
  dibs scope global --dry-run
  dibs scope global --yes
  dibs scope --target project --yes`,

	migrate: `usage: dibs migrate [.dibs|.agents/dibs] [--target .dibs|.agents/dibs]
  [--yes] [--dry-run] [--json]

Move the project store folder. Only .dibs and .agents/dibs are allowed. Requires --yes to apply.

Examples:
  dibs migrate .agents/dibs --dry-run
  dibs migrate .agents/dibs --yes
  dibs migrate --target .dibs --yes`,

	task: `usage: dibs task <list|ready|create|start|complete|edit|wait> …

Thin alias for the flat task verbs (maps to MCP todo_list / todo_status / …).

Examples:
  dibs task list --json
  dibs task start --id tmpj-31cbf7
  dibs task create --name "T" --json`,
};

export function rootHelp(): string {
	return root;
}

export function commandHelp(cmd: string): string | undefined {
	return help[cmd];
}

export function commandList(): string {
	return commands.filter((c) => c !== "task").join(", ");
}
