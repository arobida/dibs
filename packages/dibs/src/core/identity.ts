import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "./ctx.ts";
import { dibsHome } from "./store.ts";
import { detectAgent } from "./agent-verification.ts";

export const agentName = () => process.env.DIBS_AGENT || detectAgent() || "cli";

// First set (non-empty) variable that names a CLI claim owner; undefined means the shared fallback.
const ownerVars = ["DIBS_SESSION", "CODEX_THREAD_ID", "CLAUDE_CODE_SESSION_ID"];
export const cliOwnerVar = () => ownerVars.find((k) => process.env[k]);
export const cliOwner = () => { const v = cliOwnerVar(); return `cli:${v ? process.env[v] : agentName()}`; };

// GitHub username of the person at the keyboard: DIBS_USER, else git config, else gh; cached in <dibsHome>/user so the lookup runs at most once. Never throws.
export async function ghUser(ctx: Ctx): Promise<string | undefined> {
	if (process.env.DIBS_USER) return process.env.DIBS_USER;
	const cache = join(dibsHome(), "user");
	try { const cached = readFileSync(cache, "utf8").trim(); if (cached) return cached; } catch {}
	for (const [cmd, args] of [["git", ["config", "github.user"]], ["gh", ["api", "user", "--jq", ".login"]]] as const) {
		try {
			const r = await ctx.exec(cmd, [...args]), user = r.stdout.trim();
			if (r.code === 0 && user) { try { mkdirSync(dibsHome(), { recursive: true }); writeFileSync(cache, user + "\n"); } catch {} return user; }
		} catch {}
	}
}
