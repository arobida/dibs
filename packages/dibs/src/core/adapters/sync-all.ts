import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Ctx } from "../ctx.ts";
import type { Settings } from "../store.ts";
import type { syncAdapters } from "../config.ts";
import { ghUser } from "../identity.ts";
import { type Adapter, sync } from "./sync.ts";
import { thingsAdapter } from "./things/index.ts";

// Typed by syncAdapters, so a new adapter cannot be added here without its lock in scope and migrate.
const adapters = (ctx: Ctx, s: Settings): Record<(typeof syncAdapters)[number], () => Adapter> => ({ things: () => thingsAdapter(ctx, s.name) });

// Syncs every adapter with `sync` on, in order. A failing adapter doesn't stop the rest; its error is returned.
export async function syncAll(ctx: Ctx, s: Settings, file: string, make: Record<string, () => Adapter> = adapters(ctx, s)): Promise<{ name: string; error?: unknown; skipped?: boolean }[]> {
	const out: { name: string; error?: unknown; skipped?: boolean }[] = [];
	const ensureExplicit = () => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, "", { flag: "a", mode: 0o600 }); };
	for (const name of Object.keys(s.adapters).filter((n) => s.adapters[n].sync)) {
		try { if (!make[name]) throw new Error(`The ${name} sync adapter was removed. Disable adapters.${name}.sync; use dibs init --from=dex for a one-time Dex import.`); const h = s.adapters[name].human ?? "me"; if (s.file) ensureExplicit(); /* never moved by dibs, so missing means new */ const r = await sync(file, s.base, make[name](), h === "me" ? (await ghUser(ctx) ?? (() => { throw new Error('human "me" could not be resolved: set DIBS_USER or git config github.user'); })()) : h); out.push(r === "skipped" ? { name, skipped: true } : { name }); } catch (error) { out.push({ name, error }); }
	}
	return out;
}
