import { ensureGlobalHome } from "../core/store.ts";

if (!process.env.DIBS_NO_POSTINSTALL) {
	try { ensureGlobalHome(); } catch {}
}
