-- UI tests for the dibs task panels: drives real agent TUIs in tabs of the caller's Rex session.
-- Usage: vp run test:ui   (builds first), or: rex do packages/dibs/test/e2e/panel.lua [agent=pi|claude|opencode]
-- Needs Rex and the agent CLIs on PATH.
-- No prompts are sent, so no model tokens are spent; only the panel UI is exercised.
-- Claude's panel reads tasks through the plugin's MCP server; the other panels read this checkout's core directly.
local L = require("lib")
local sh, root, expect, type_line = L.sh, L.root, L.expect, L.type_line

-- Each agent: how to start it with the local plugin, the slash command that switches to the project view, and whether the panel reloads on its own.
local agents = {
  pi = {
    cmd = 'exec pi --model openai/gpt-6-luna --thinking low --no-session -ne -e "$ROOT/plugins/pi/index.ts"',
    project = "/todos project",
    live = true,
  },
  claude = {
    -- Claude Code loads plugin modules only in a trusted folder: claude-trust.sh adds the temp folder
    -- to ~/.claude.json for the run and removes it afterwards.
    trust = true,
    fail = { ["Yes, I trust this folder"] = "trust prompt shown: claude-trust.sh did not take effect", ["Allow external CLAUDE.md file imports"] = "imports prompt shown: claude-trust.sh did not take effect" },
    setup = function(dir)
      sh({ "cp", "-R", root .. "/dist/claude-code", dir .. "/plugin" })
      -- The published .mcp.json runs npx; the test runs this checkout's CLI through the shim, so shim.log proves it.
      local f = assert(io.open(dir .. "/plugin/.mcp.json", "w"))
      f:write(rex.json.encode({ mcpServers = { dibs = { command = dir .. "/bin/dibs", args = { "mcp" } } } }))
      f:close()
    end,
    cmd = 'exec claude --model claude-haiku-5-5 --effort low --plugin-dir "$DIR/plugin"',
    project = "/todos project",
    live = true, -- polls every 3 s
    clear = true, -- /clear resets the panel's state; the panel must come back without a task change
    cli = true, -- the MCP server's "mcp" call lands in shim.log
  },
  opencode = {
    -- A private config dir so the test never edits the user's cli.json.
    setup = function(dir)
      sh({ "mkdir", "-p", dir .. "/xdg/opencode" })
      local f = assert(io.open(dir .. "/xdg/opencode/cli.json", "w"))
      -- The directory, not plugin/tui.tsx: opencode 2.3.2 ignores a file path here.
      f:write(rex.json.encode({ plugins = { root .. "/plugins/opencode" } }))
      f:close()
      -- Rex-driven tests use GPT-6 Luna on low thinking.
      f = assert(io.open(dir .. "/xdg/opencode/opencode.json", "w"))
      f:write(rex.json.encode({ model = "openai/gpt-6-luna#low" }))
      f:close()
    end,
    -- --standalone: the shared background service would use the user's config instead.
    cmd = 'XDG_CONFIG_HOME="$DIR/xdg" exec opencode --standalone',
    -- The panel lives in the session view's composer; a "!" shell command opens a session without the model.
    -- opencode shows a "What's new" popup on each fresh config dir after an upgrade; Esc closes it.
    open = { ready = "Ask anything", line = "!echo dibs-ui", dismiss = { ["What's new"] = "\27" } },
    project = "/tasks-view", -- cycles current -> project
    live = true, -- the panel imports the dibs core from this checkout through the workspace link
  },
}

local function run(name, a)
  -- In the dedicated testing directory, not /tmp: agents already trust and may write there, so no permission prompts.
  sh({ "mkdir", "-p", L.dev .. "/ui" })
  local dir = sh({ "mktemp", "-d", L.dev .. "/ui/dibs-ui.XXXXXX" })
  L.isolate(dir)
  -- "dibs" on PATH is this checkout, so CLI-driven panels test local code, not npm.
  sh({ "mkdir", dir .. "/bin" })
  local shim = assert(io.open(dir .. "/bin/dibs", "w"))
  shim:write('#!/bin/sh\necho "$*" >> "' .. dir .. '/shim.log"\nexec node "' .. root .. '/packages/dibs/lib/cli/index.js" "$@"\n')
  shim:close()
  sh({ "chmod", "+x", dir .. "/bin/dibs" })
  -- DIBS_HOME keeps the user's global store and adapters (Dex, Things) out of the test.
  local env = { DIBS_TRUST = "1", DIBS_AGENT = "ui-test", DIBS_HOME = dir .. "/home" }
  sh({ dir .. "/bin/dibs", "create", "seed task alpha" }, { cwd = dir, env = env })
  os.remove(dir .. "/shim.log")
  if a.setup then a.setup(dir) end

  -- Trust and the tab are made inside pcall, so a failure here still revokes trust in ~/.claude.json and removes dir.
  local step, win = "start", nil
  local ok, e = pcall(function()
    if a.trust then L.trust("add", dir) end
    -- rex do runs from the user's terminal, so its PATH is the interactive one.
    local b
    win, b = L.tab(name, dir, 'export ROOT="$1" DIR="$2" PATH="$2/bin:$3" DIBS_HOME="$2/home"; ' .. a.cmd, root, dir, os.getenv("PATH"))
    if a.open then
      expect(b, { a.open.ready }, 60, nil, a.open.dismiss)
      type_line(b, a.open.line)
    end
    expect(b, { "Current tasks", "No tasks worked on in this session yet" }, 60, a.fail)
    if a.cli then
      local f = io.open(dir .. "/shim.log")
      local log = f and f:read("*a") or ""
      if f then f:close() end
      if log == "" then error({ error = "the panel never ran this checkout's dibs (shim.log empty)" }, 0) end
    end
    step = "switch to project view"
    type_line(b, a.project)
    -- A new store starts with the onboarding "Hello World" task, hence 2.
    expect(b, { "Project tasks (2 open)", "seed task alpha", "Hello World" }, 15)
    if a.live then
      step = "live reload"
      sh({ dir .. "/bin/dibs", "create", "beta from another agent" }, { cwd = dir, env = env })
      expect(b, { "Project tasks (3 open)", "beta from another agent" }, 15)
      -- Another agent completing a task (what ends a todo_wait) must reload the panel too.
      step = "live completion"
      local out = sh({ dir .. "/bin/dibs", "create", "gamma to complete" }, { cwd = dir, env = env })
      local id = out:match("task (%S+)") or error({ error = "no task id in: " .. out }, 0)
      expect(b, { "Project tasks (4 open)" }, 15)
      sh({ dir .. "/bin/dibs", "complete", id }, { cwd = dir, env = env })
      expect(b, { "Project tasks (3 open)" }, 15)
    end
    if a.clear then
      step = "/clear"
      -- From the current view: /clear resets the view to it, so the panel's reply stays the same.
      type_line(b, "/todos current")
      expect(b, { "Current tasks" }, 15)
      type_line(b, "/clear")
      rex.sleep(3) -- the old panel is still on screen until /clear runs
      expect(b, { "Current tasks", "No tasks worked on in this session yet" }, 15)
    end
  end)
  if win then L.close(win) end
  if a.trust then pcall(L.trust, "remove", dir) end
  sh({ "rm", "-rf", dir })
  if ok then return { agent = name, ok = true } end
  if type(e) ~= "table" then e = { error = tostring(e) } end
  e.agent, e.ok, e.step = name, false, step
  return e
end

local names = rex.args.agent and { rex.args.agent } or { "pi", "claude", "opencode" }
local results, failed = {}, false
for _, n in ipairs(names) do
  local a = agents[n] or error("unknown agent: " .. n, 0)
  local done, r = pcall(run, n, a)
  if not done then r = { agent = n, ok = false, step = "setup", error = tostring(r) } end
  print((r.ok and "ok   " or "FAIL ") .. n .. (r.ok and "" or " at " .. r.step))
  failed = failed or not r.ok
  table.insert(results, r)
end
if failed then
  print(rex.json.encode(results, { indent = true }))
  rex.stop(1)
end
