/** @jsxImportSource @opentui/solid */
// Live dibs task panel for opencode. API per https://opencode.ai/docs/build/plugins/cli
import { Plugin } from "@opencode/plugin/tui"
import { createSignal, For, Show, onCleanup } from "solid-js"
import { glyph, panel as panelOf, views } from "@dibs.ai/dibs/core/panel.ts"
import { findRoot, openStore } from "@dibs.ai/dibs/core/store.ts"
import { LiveTasks } from "@dibs.ai/dibs/core/live.ts"
import { findId, readTasks } from "@dibs.ai/dibs/core/tasks.ts"
import type { Ctx } from "@dibs.ai/dibs/core/ctx.ts"
import { taskCalls } from "./calls.ts"

const COLOR = { done: "#5faf5f", started: "#d7af00", open: "#808080" }

export default Plugin.define({
	id: "dibs.panel",
	setup(context) {
		const [view, setView] = createSignal<(typeof views)[number]>("current")
		const [collapsed, setCollapsed] = createSignal(false)
		const [tasks, setTasks] = createSignal<LiveTasks["tasks"] | null>(null)
		// Tasks worked on, per root session: opencode reports every session's events here, and a subagent's work counts for its root.
		const [mine, setMine] = createSignal<Record<string, string[]>>({})
		const cwd = context.location?.directory ?? process.cwd()

		// Same trust and temp-store rules as the CLI; the panel only lists, so it never needs exec.
		const ctx: Ctx = { cwd, trusted: () => process.env.DIBS_TRUST === "1" || !!findRoot(cwd), sessionId: () => process.env.DIBS_SESSION ?? cwd, exec: async () => ({ stdout: "", stderr: "not available in the opencode panel", code: 127 }) }
		const panel = (session: string) => { const t = tasks(); return t && panelOf(t, view(), new Set(mine()[context.data.session.root(session)])) }
		let live: LiveTasks | undefined
		// Reopens when the store moved (scope change, migrate); a store that cannot be read hides the panel.
		const refresh = (): void => {
			try {
				const { file } = openStore(ctx)
				if (live?.file === file) return live.refresh()
				live?.close()
				live = undefined
				const next = live = new LiveTasks(file)
				next.addEventListener("change", () => setTasks(next.tasks))
				next.addEventListener("error", () => setTasks(null))
				setTasks(next.tasks)
			} catch { setTasks(null) }
		}

		let timer: ReturnType<typeof setTimeout> | undefined
		const onTool = ({ data }: { data: { sessionID: string; metadata?: Record<string, unknown> } }) => {
			const calls = taskCalls(data.metadata)
			if (!calls) return
			try {
				const { file } = openStore(ctx), items = readTasks(file), root = context.data.session.root(data.sessionID)
				const ids = calls.ids.flatMap((id) => { try { return [findId(items, id, file)] } catch { return [] } })
				if (ids.length) setMine((all) => ({ ...all, [root]: [...new Set([...(all[root] ?? []), ...ids])] }))
			} catch {} // refresh() below hides the panel when the store cannot be read
			clearTimeout(timer)
			timer = setTimeout(refresh, 200)
		}
		// A script that fails halfway has still made its earlier calls.
		const stops = [context.data.on("session.tool.success", onTool), context.data.on("session.tool.failed", onTool)]

		const cycle = () => { setView(views[(views.indexOf(view()) + 1) % views.length]) }
		const toggle = () => setCollapsed(!collapsed())
		// Same keys as the Pi panel; also in the command palette and as slash commands.
		// U: ctrl+shift+* may not reach the app in terminals without kitty keyboard protocol.
		context.keymap.layer(() => ({
			mode: "global", priority: 10,
			commands: [
				{ id: "dibs.view", title: "Cycle task view", bind: "ctrl+shift+v", palette: true, slash: { name: "tasks-view" }, run: cycle },
				{ id: "dibs.toggle", title: "Toggle task panel", bind: "ctrl+shift+t", palette: true, slash: { name: "tasks-toggle" }, run: toggle },
			],
			bindings: ["dibs.view", "dibs.toggle"],
		}))

		context.ui.slot({
			append: "session.composer.top",
			render: (props) => {
				refresh()
				// Backup for changes the file watcher misses.
				const poll = setInterval(refresh, 30_000)
				onCleanup(() => clearInterval(poll))
				return (
					<Show when={panel(props.sessionID)}>
						{(p) => (
							<box flexDirection="column">
								<text fg="#5fafd7">{`● ${p().title}  ctrl+shift+v: view`}</text>
								<Show when={!collapsed()} fallback={<text fg="#808080">  ctrl+shift+t to expand</text>}>
									<For each={p().rows}>{(r) => <text fg={COLOR[r.state]}>{`  ${glyph[r.state]} #${r.id} ${r.name}`}</text>}</For>
									<Show when={p().more > 0}><text fg="#808080">{`  +${p().more} more`}</text></Show>
									<Show when={p().empty}><text fg="#808080">{`  ${p().empty}`}</text></Show>
								</Show>
							</box>
						)}
					</Show>
				)
			},
		})
		return () => { for (const stop of stops) stop(); clearTimeout(timer); live?.close() }
	},
})
