import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ask } from "./util.ts";
import { addLink, initStore, settings, storeFile } from "./store.ts";
import { runFile } from "./tasks.ts";
import type { Ctx } from "./ctx.ts";

const guide = join(dirname(fileURLToPath(import.meta.url)), "../../demo/demo-ascii-guide.md");
const open = "open demo.html in the default browser (`open` on macOS, `xdg-open` on Linux, `start` on Windows)";
export type DemoResult = { dir: string; ids: { A: string; B: string; C: string; P: string }; prompts: Record<string, string> };

export async function demo(opts: { dir?: string; agents: 1 | 3 }): Promise<DemoResult> {
	const dir = opts.dir ?? mkdtempSync(join(tmpdir(), "dibs-demo-"));
	const entries = existsSync(dir) ? readdirSync(dir) : [];
	// An empty .dibs/ is the isolation step the bench creates first; anything else (including a non-empty .dibs/) is refused.
	const sub = join(dir, ".dibs"), emptyDibs = entries.length === 1 && entries[0] === ".dibs" && statSync(sub).isDirectory() && readdirSync(sub).length === 0;
	if (entries.length && !emptyDibs) throw new Error(`demo folder must be empty: ${dir}`);
	mkdirSync(join(dir, ".dibs"), { recursive: true }); // a .dibs folder makes this a trusted dibs project of its own
	const ctx: Ctx = { cwd: dir, trusted: () => true, sessionId: () => "dibs-demo", exec: async () => ({ stdout: "", stderr: "", code: 0 }) };
	initStore(ctx);
	const file = storeFile(ctx, settings(ctx));
	const mk = async (name: string, description: string, parent?: string, blocked?: string[]) => {
		const out = await runFile(file, ["create", name, "--description", description, ...(parent ? ["--parent", parent] : []), ...(blocked ? ["--blocked-by", blocked.join(",")] : []), "--created-by", "dibs demo", "--claim", "cli:dibs-demo"]);
		return /task (\S+)/.exec(out)![1];
	};
	const P = await mk("demo page saying I ❤️‍🔥 DIBS", "Parent of the demo tasks; done when demo.html opens");
	const A = await mk("write art.txt: the ASCII-art words I and DIBS", "Follow ascii-guide.md exactly: copy its glyphs, build the two blocks as it says, and run its checks before saving.", P);
	const C = await mk("write style.css: dark fiery page with a huge beating heart", "Dark background. A .banner class: a flex row, centered on the page both ways, items vertically centered, gap 3rem. The two words are monospace <pre> blocks with an orange-to-red gradient on their text. A .heart class: font-size 12rem, line-height 1, display inline-block, transform-origin center, running @keyframes heartbeat (scale 1 -> 1.3 -> 1 -> 1.15 -> 1, about 1.2 s, infinite). Under prefers-reduced-motion: reduce, turn the animation off. A .credits footer fixed to the bottom of the page: a small muted heading, then its cards in a centered row that wraps, gap 0.75rem. A .card class: a little card with a rounded border in a faint orange, a dark translucent background, padding 0.5rem 0.9rem, small text; inside it, a .task line in muted text and a .agent line in bold orange.", P);
	const B = await mk("build demo.html: the I ❤️‍🔥 DIBS page", `Title 'I ❤️‍🔥 DIBS'. One <div class="banner" role="img" aria-label="I love DIBS"> holding, in this order: a <pre> with block 1 of art.txt (the I), <span class="heart" aria-hidden="true">❤️‍🔥</span> in the middle, and a <pre> with block 2 of art.txt (DIBS). Copy both blocks unchanged. After the banner, a <footer class="credits"> with an <h2>Credits</h2> and one <div class="card"> per agent or subagent credit: for each of tasks '${A}', '${C}' and this one, a card holding <div class="task"> with the task title and <div class="agent"> with its completed_by agent (read them with todo_list); this task is not complete yet, so credit yourself by your agent name. Link style.css.`, P, [A, C]);
	copyFileSync(guide, join(dir, "ascii-guide.md"));
	writeFileSync(join(dir, "plan.md"), "# Demo plan\n\n## Next\n\n## Done\n");
	for (const t of [A, C]) await addLink(ctx, t, "plan.md", "Next");
	const each = "read its full description with todo_list, claim it, do exactly what the description says, and complete it with a short result. dibs records you as the agent that completed it.";
	const prompts: Record<string, string> = {
		single: `Do the dibs demo in this folder, in order. First the two dibs tasks linked under Next in plan.md (${A} and ${C}): read each with todo_link_resolve, then ${each} Then task ${B}, which is blocked by ${A} and ${C}: ${each} Then complete the parent task ${P} with result 'demo ready'. Add a dibs link to ${B} under Done in plan.md with todo_link_add. Finally ${open}.`,
	};
	if (opts.agents === 3) Object.assign(prompts, {
		L: `Work on dibs task ${B} only. It is blocked by ${A} and ${C}, which other agents are doing: wait for both with one todo_wait call on those two ids (not on ${B}), then ${each} Then add a dibs link to ${B} under Done in plan.md with todo_link_add, and complete the parent task ${P} with result 'demo ready'. Finally ${open}.`,
		K: `Read plan.md. Do the first dibs task linked under Next: read it with todo_link_resolve, ${each} Don't touch other tasks.`,
		M: `Read plan.md. Do the second dibs task linked under Next: read it with todo_link_resolve, ${each} Don't touch other tasks.`,
	});
	return { dir, ids: { A, B, C, P }, prompts };
}

export function demoText(r: DemoResult): string {
	const p = r.prompts;
	return [`Demo folder: ${r.dir}`, ...(p.K
		? ["Start three agent sessions in that folder (cd " + r.dir + "), with dibs installed for them, and give each its prompt:", ...[["Agent 1 (art)", p.K], ["Agent 2 (style)", p.M], ["Agent 3 (page; start it first so it waits)", p.L]].map(([n, t]) => `\n${n}:\n${t}`)]
		: [`Start your agent in that folder (cd ${r.dir}), with dibs installed for it, and paste this prompt:`, `\n${p.single}`])].join("\n");
}

export const promptDemo = () => ask("Try the I ❤️‍🔥 DIBS demo? It builds a small web page in a throwaway folder with your agent. [y/N] ");

// Runs the demo on consent or a yes at the prompt; never asks when not interactive.
export async function offerDemo(opts: { consent?: boolean; interactive: boolean }, prompt = promptDemo): Promise<DemoResult | undefined> {
	if (!opts.consent) {
		if (!opts.interactive) return;
		const a = (await prompt())?.trim().toLowerCase();
		if (a !== "y" && a !== "yes") return;
	}
	return demo({ agents: 1 });
}
