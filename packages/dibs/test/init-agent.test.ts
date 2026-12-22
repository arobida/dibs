import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { initAgent, mcpCommand } from "../src/core/init-agent.ts";
import type { Ctx } from "../src/core/ctx.ts";
import { spawnSync } from "node:child_process";
import { initStore } from "../src/core/store.ts";
let ctx: Ctx;
beforeEach(() => {
 const root = mkdtempSync(join(tmpdir(), "dibs-agent-"));
 vi.stubEnv("HOME", root); vi.stubEnv("PI_CODING_AGENT_DIR", join(root,"pi")); vi.stubEnv("CODEX_HOME", join(root,"codex"));
 vi.stubEnv("DIBS_HOME", join(root,"dibs-home")); vi.stubEnv("DIBS_FILE", ""); vi.stubEnv("DIBS_SCOPE", "project"); vi.stubEnv("DIBS_THINGS_TOKEN", "");
 ctx = { cwd: join(root,"project"), trusted: () => true, sessionId: () => "test", exec: vi.fn(async (cmd: string, args: string[]) => ({ code: 0, stdout: cmd === "codex" && args[1] === "list" ? "[]" : "", stderr: "" })) };
 mkdirSync(ctx.cwd);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
test.each([undefined, "", "no"])("no consent %s never writes/executes", async answer => {
 expect((await initAgent(ctx,"cursor",{ interactive:true,confirm:async()=>answer })).status).toBe("pending");
 expect(existsSync(join(ctx.cwd,".cursor"))).toBe(false); expect(ctx.exec).not.toHaveBeenCalled();
});
test("nonTTY never installs", async()=> {
 await initAgent(ctx,"pi",{interactive:false}); expect(ctx.exec).not.toHaveBeenCalled();
});
test.each(["pi","claude-code"] as const)("explicit %s commands and no runtime claim",async agent=> {
 const result=await initAgent(ctx,agent,{interactive:false,consent:true});
 expect(result.status).toBe("configured"); expect(result.message).toContain("not proof");
 expect(vi.mocked(ctx.exec).mock.calls.map(c=>[c[0],c[1]])).toEqual(agent === "pi" ? [["pi",["install","npm:@dibs.ai/pi"]]] : [["claude",["plugin","marketplace","add","arobida/dibs"]],["claude",["plugin","install","dibs@dibs"]]]);
});
test("claude-code proceeds to plugin install if marketplace is already added, and reports missing executable on 127", async () => {
 vi.mocked(ctx.exec).mockResolvedValueOnce({ code: 1, stdout: "", stderr: "already exists" }).mockResolvedValueOnce({ code: 0, stdout: "", stderr: "" });
 expect((await initAgent(ctx, "claude-code", { interactive: false, consent: true })).status).toBe("configured");
 vi.mocked(ctx.exec).mockReset();
 vi.mocked(ctx.exec).mockResolvedValueOnce({ code: 127, stdout: "", stderr: "ENOENT" });
 const missing = await initAgent(ctx, "claude-code", { interactive: false, consent: true });
 expect(missing.status).toBe("error"); expect(missing.message).toContain("Executable not found on PATH");
 expect(ctx.exec).toHaveBeenCalledTimes(1);
});
test("redacts errors and stdout/stderr",async()=> {
 vi.mocked(ctx.exec).mockResolvedValue({code:1,stdout:"SECRET",stderr:"SECRET"});
 const result=await initAgent(ctx,"pi",{interactive:false,consent:true});
 expect(result.status).toBe("error"); expect(JSON.stringify(result)).not.toContain("SECRET"); expect(result.message).toContain("no rollback");
});
test.each(["cursor","opencode"] as const)("%s merges and preserves customized files on explicit rerun",async agent=> {
 const path=join(ctx.cwd,agent==="cursor"?".cursor/mcp.json":"opencode.json"); mkdirSync(dirname(path),{recursive:true}); writeFileSync(path,'{"custom":42}\n',{mode:0o600});
 const result=await initAgent(ctx,agent,{consent:true,interactive:false}); expect(result.status).toBe("configured");
 expect(JSON.parse(readFileSync(path,"utf8")).custom).toBe(42);expect(readFileSync(path,"utf8")).toContain(`"DIBS_AGENT": "${agent}"`);expect(statSync(path).mode & 0o777).toBe(0o600);
 const skill=join(ctx.cwd,`.${agent}/skills/dibs/SKILL.md`);writeFileSync(skill,"custom skill");
 const before=readFileSync(path,"utf8"); await initAgent(ctx,agent,{consent:true,interactive:false});
 expect(readFileSync(path,"utf8")).toBe(before);expect(readFileSync(skill,"utf8")).toBe("custom skill"); expect(ctx.exec).not.toHaveBeenCalled();
 const confirm=vi.fn();expect((await initAgent(ctx,agent,{interactive:true,confirm})).status).toBe("unchanged");expect(confirm).not.toHaveBeenCalled();
});
test("mcpCommand prefers global dibs on PATH and ignores node_modules/.bin", () => {
 const bin = mkdtempSync(join(tmpdir(), "dibs-bin-"));
 const localBin = join(bin, "node_modules", ".bin"); mkdirSync(localBin, { recursive: true });
 const localExe = join(localBin, "dibs"); writeFileSync(localExe, "#!/bin/sh\n"); chmodSync(localExe, 0o755);
 expect(mcpCommand(localBin)).toEqual(["npx", "-y", "@dibs.ai/dibs@latest", "mcp"]);
 const globalExe = join(bin, "dibs"); writeFileSync(globalExe, "#!/bin/sh\n"); chmodSync(globalExe, 0o755);
 expect(mcpCommand(bin)).toEqual(["dibs", "mcp"]);
});
test.each(['broken', '[]','{"mcpServers":[]}','{"mcpServers":{"dibs":{"command":"custom"}}}'])("preserves unsafe cursor config %s",async content=> {
 const path=join(ctx.cwd,".cursor/mcp.json");mkdirSync(dirname(path),{recursive:true});writeFileSync(path,content);
 expect((await initAgent(ctx,"cursor",{interactive:false,consent:true})).status).not.toBe("configured");expect(readFileSync(path,"utf8")).toBe(content);
});
test("Codex preserves an existing dibs server without parsing or rewriting TOML",async()=> {
 const path=join(process.env.CODEX_HOME!,"config.toml");mkdirSync(dirname(path),{recursive:true});writeFileSync(path,'[mcp_servers.dibs]\ncommand="custom"');
 vi.mocked(ctx.exec).mockResolvedValue({ code: 0, stdout: '[{"name":"dibs"}]', stderr: "" });
 expect((await initAgent(ctx,"codex",{interactive:false,consent:true})).status).toBe("pending");expect(ctx.exec).toHaveBeenCalledExactlyOnceWith("codex",["mcp","list","--json"]);expect(readFileSync(path,"utf8")).toContain('command="custom"');
});
test("Codex adds dibs alongside other servers using the host CLI",async()=> {
 vi.stubEnv("PATH", "");
 vi.mocked(ctx.exec).mockResolvedValue({ code: 0, stdout: '[{"name":"other"}]', stderr: "" });
 await initAgent(ctx,"codex",{interactive:false,consent:true});expect(ctx.exec).toHaveBeenCalledWith("codex",["mcp","add","dibs","--env","DIBS_AGENT=codex","--","npx","-y","@dibs.ai/dibs@latest","mcp"]);
});
test.each(['invalid', '{}', '[{}]'])("Codex inspection %s cannot authorize overwriting configuration",async stdout=> {
 vi.mocked(ctx.exec).mockResolvedValue({ code: 0, stdout, stderr: "" });
 expect((await initAgent(ctx,"codex",{interactive:false,consent:true})).status).toBe("error");expect(ctx.exec).toHaveBeenCalledTimes(1);
});
test("skill asset resolves from source and build and is packaged",()=> {
 for(const base of ["src/core","lib/core"])expect(existsSync(join(process.cwd(),base,"../../skills/dibs/SKILL.md"))).toBe(true);
 expect(JSON.parse(readFileSync("package.json","utf8")).files).toContain("skills/");
});
test.each(["pi", "claude-code"] as const)("configured %s does not reprompt but explicit repair executes",async agent=> {
 const path=agent==="pi" ? join(process.env.PI_CODING_AGENT_DIR!,"settings.json") : join(process.env.HOME!,".claude/plugins/installed_plugins.json");
 mkdirSync(dirname(path),{recursive:true});writeFileSync(path,JSON.stringify(agent==="pi"?{packages:["npm:@dibs.ai/pi"]}:{plugins:{"dibs@dibs":[{scope:"user"}]}}));
 const confirm=vi.fn(); expect((await initAgent(ctx,agent,{interactive:true,confirm})).status).toBe("unchanged");expect(confirm).not.toHaveBeenCalled();expect(ctx.exec).not.toHaveBeenCalled();
 await initAgent(ctx,agent,{interactive:false,consent:true});expect(ctx.exec).toHaveBeenCalled();
});
test("CLI setup from a nested folder writes host files at the resolved project root",()=> {
 initStore(ctx); const nested=join(ctx.cwd,"nested");mkdirSync(nested);
 const run=spawnSync("node",[join(import.meta.dirname,"../src/cli/index.ts"),"init","--agent=cursor","--install-agent","--adapter=none","--json"],{cwd:nested,env:process.env,encoding:"utf8",timeout:10000});
 expect(run.status).toBe(0);expect(JSON.parse(run.stdout).agentSetup.status).toBe("configured");
 expect(existsSync(join(ctx.cwd,".cursor/mcp.json"))).toBe(true);expect(existsSync(join(nested,".cursor"))).toBe(false);
 expect(JSON.parse(run.stdout).doctor.checks).toContainEqual(expect.objectContaining({name:"agent-config",status:"pass"}));
});
test("CLI supports --version, -h, init -y, and setup [--list | <agent>]", () => {
 const cli = (...args: string[]) => spawnSync("node", [join(import.meta.dirname, "../src/cli/index.ts"), ...args], { cwd: ctx.cwd, env: { ...process.env, XDG_CACHE_HOME: join(tmpdir(), "dibs-test-cache") }, encoding: "utf8", timeout: 10000 });
 const pkgVersion = JSON.parse(readFileSync("package.json", "utf8")).version;
 expect(cli("--version").stdout.trim()).toBe(pkgVersion);
 expect(cli("-v").stdout.trim()).toBe(pkgVersion);
 expect(cli("-h").stdout).toContain("init, setup, doctor");
 expect(cli("setup", "--help").stdout).toContain("dibs setup cursor --yes");
 const listed = cli("setup", "--list", "--json");
 expect(listed.status).toBe(0);
 expect(JSON.parse(listed.stdout).agents.map((a: any) => a.agent)).toEqual(["pi", "claude-code", "codex", "opencode", "cursor"]);
 const quick = cli("init", "-y", "--json");
 expect(quick.status).toBe(0);
 expect(JSON.parse(quick.stdout).doctor.ok).toBe(true);
 expect(cli("setup", "cursor", "--json").status).toBe(1);
 const setup = cli("setup", "cursor", "--yes", "--json");
 expect(setup.status).toBe(0);
 expect(JSON.parse(setup.stdout).agentSetup.status).toBe("configured");
 expect(existsSync(join(ctx.cwd, ".cursor/mcp.json"))).toBe(true);
 expect(existsSync(join(ctx.cwd, ".cursor/skills/dibs/SKILL.md"))).toBe(true);
});
test("thrown command error is redacted",async()=> {
 vi.mocked(ctx.exec).mockRejectedValue(new Error("SECRET"));const result=await initAgent(ctx,"pi",{interactive:false,consent:true});expect(result.status).toBe("error");expect(JSON.stringify(result)).not.toContain("SECRET");
});
