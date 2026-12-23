import { cpSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

export function build(name: string, root = resolve(import.meta.dirname, ".."), out = join(root, "dist", name)) {
	if (!/^[\w-]+$/.test(name)) throw new Error(`unknown agent: ${name}`);
	if (!existsSync(join(root, "plugins", name))) throw new Error(`unknown agent: ${name}`);
	rmSync(out, { recursive: true, force: true });
	cpSync(join(root, "packages/dibs/skills"), join(out, "skills"), { recursive: true });
	cpSync(join(root, "plugins", name), out, { recursive: true, dereference: true }); // plugin wins on same path; plugins/claude-code/skills is a symlink
}

if (import.meta.main) try { build(process.argv[2] ?? ""); } catch (e) { console.error((e as Error).message); process.exit(1); }
