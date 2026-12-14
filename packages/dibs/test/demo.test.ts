import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { demo, offerDemo } from "../src/core/demo.ts";

const cli = join(import.meta.dirname, "../src/cli/index.ts");
beforeEach(() => { vi.stubEnv("DIBS_HOME", mkdtempSync(join(tmpdir(), "dibs-home-"))); vi.stubEnv("DIBS_FILE", ""); vi.stubEnv("DIBS_SCOPE", "project"); });
afterEach(() => vi.unstubAllEnvs());

test("demo creates four tasks, plan.md links, the guide and the prompts", async () => {
	const r = await demo({ agents: 3 }), { A, B, C, P } = r.ids;
	const tasks = JSON.parse(spawnSync("node", [cli, "list", "--json"], { cwd: r.dir, encoding: "utf8", env: process.env }).stdout);
	expect(tasks).toHaveLength(4);
	const t = (id: string) => tasks.find((x: any) => x.id === id);
	expect([t(A).parent, t(C).parent, t(B).parent]).toEqual([P, P, P]);
	expect(t(B).blocked_by.sort()).toEqual([A, C].sort());
	expect(t(P).created_by).toBe("dibs demo");
	expect(readFileSync(join(r.dir, "plan.md"), "utf8").match(/\]\(dibs:\/\//g)).toHaveLength(2);
	expect(existsSync(join(r.dir, "ascii-guide.md"))).toBe(true);
	expect(r.prompts.L).toContain(A); expect(r.prompts.L).toContain(C); expect(r.prompts.single).toContain(P);
	expect(Object.keys(r.prompts).sort()).toEqual(["K", "L", "M", "single"]);
	await expect(demo({ dir: r.dir, agents: 1 })).rejects.toThrow("empty");
});

test("one agent gets only the single prompt", async () => expect(Object.keys((await demo({ agents: 1 })).prompts)).toEqual(["single"]));

test("demo accepts a folder whose only entry is an empty .dibs, refuses a non-empty one", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dibs-demo-dir-")); mkdirSync(join(dir, ".dibs"));
	expect((await demo({ dir, agents: 1 })).dir).toBe(dir);
	const busy = mkdtempSync(join(tmpdir(), "dibs-demo-busy-")); mkdirSync(join(busy, ".dibs")); writeFileSync(join(busy, ".dibs", "todos.txt"), "");
	await expect(demo({ dir: busy, agents: 1 })).rejects.toThrow("empty");
});

test("cli rejects --agents 2", () => {
	const p = spawnSync("node", [cli, "demo", "--agents", "2"], { encoding: "utf8", env: process.env });
	expect(p.status).toBe(1);
	expect(p.stderr).toContain("--agents");
});

test("init offer asks only when interactive and runs the demo on yes", async () => {
	const prompt = vi.fn(async () => "y");
	expect(await offerDemo({ interactive: false }, prompt)).toBeUndefined();
	expect(prompt).not.toHaveBeenCalled();
	expect(await offerDemo({ interactive: true }, vi.fn(async () => "n"))).toBeUndefined();
	expect((await offerDemo({ interactive: true }, prompt))?.ids.A).toBeTruthy();
	expect(prompt).toHaveBeenCalledOnce();
	expect(await offerDemo({ interactive: false, consent: true }, prompt)).toBeTruthy();
	expect(prompt).toHaveBeenCalledOnce();
});
