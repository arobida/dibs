-- Drives the agents of a multi-agent scenario in tabs of the caller's Rex session.
-- run-scenario.sh does setup, watch and collect; this does the Rex parts:
--   rex do scenario.lua cmd=agent n=<scenario> name=<NAME> model=<pi model | claude[/<model>] | opencode[/<provider/model#variant>]>
--   rex do scenario.lua cmd=say n=<scenario> name=<NAME> prompt="<text>"
--   rex do scenario.lua cmd=screens n=<scenario>   (saves every agent's screen to evidence/<NAME>.screen.txt)
--   rex do scenario.lua cmd=teardown n=<scenario>  (saves the screens, then closes the tabs)
-- Default models: Claude Code claude-haiku-5-5 on low effort; Pi and opencode openai/gpt-6-luna on low thinking.
local L = require("lib")
local sh = L.sh
local a = rex.args
local N = assert(a.n, "n=<scenario> required")
local ROOT = (os.getenv("DIBS_E2E_ROOT") or L.dev .. "/e2e") .. "/" .. N
local W, AG, E = ROOT .. "/work", ROOT .. "/agents", ROOT .. "/evidence"
local now = function() return os.date("!%Y-%m-%dT%H:%M:%SZ") end
local function read(p) local f = io.open(p); if not f then return nil end; local s = f:read("*a"); f:close(); return (s:gsub("%s+$", "")) end
local function write(p, s) local f = assert(io.open(p, "w")); f:write(s); f:close() end
local function append(p, s) local f = assert(io.open(p, "a")); f:write(s); f:close() end
local function q(s) return "'" .. s:gsub("'", "'\\''") .. "'" end
local function block(name) return assert(read(AG .. "/" .. name), "no agent " .. name):match(" (%S+)$") end
-- Counts lines holding a fixed string in the files a shell glob matches; 0 when none exist.
-- Transcripts are JSONL, so the needle is JSON-escaped first: a prompt with " or \ would never match raw.
local function grepc(glob, needle)
  local r = rex.exec({ "sh", "-c", "cat " .. glob .. ' 2>/dev/null | grep -cF -- "$1"', "sh", rex.json.encode(needle):sub(2, -2) })
  return tonumber(r and r.stdout:match("%d+")) or 0
end

-- One entry per agent kind: how to start it, the screen text that means its input is ready,
-- popups to close first, and seen(), a count that grows once a prompt reaches the agent.
local kinds = {
  claude = {
    default = "claude-haiku-5-5",
    -- Plugin from setup, transcript found by session id. User settings (hooks) are skipped like Pi's
    -- --no-extensions; full Bash like Pi; anything else is denied, not prompted.
    start = function(name, model)
      local uuid = sh({ "uuidgen" }):lower()
      write(AG .. "/" .. name .. ".claude", uuid)
      return "claude --model " .. q(model) .. " --effort low --session-id " .. uuid .. " --plugin-dir " .. q(ROOT .. "/claude-plugin")
        .. " --setting-sources project,local --permission-mode dontAsk --allowedTools mcp__plugin_dibs_dibs Read Write Edit Bash"
    end,
    ready = { "don't ask on" },
    seen = function(name, p) return grepc('"$HOME"/.claude/projects/*/' .. read(AG .. "/" .. name .. ".claude") .. ".jsonl", p:sub(1, 60)) end,
  },
  opencode = {
    default = "openai/gpt-6-luna#low",
    -- The real `dibs setup opencode` path, then MCP pinned to the CLI under test, every permission allowed,
    -- and the model in opencode.json (the TUI has no --model flag).
    start = function(_, model)
      sh({ "sh", "-c", [[cd "$1/work" && . "$1/env.sh" && dibs setup opencode --yes >/dev/null && jq --arg d "$1/bin/dibs" --arg m "$2" '.mcp.dibs.command=[$d,"mcp"] | .permission="allow" | .model=$m' opencode.json > o.tmp && mv o.tmp opencode.json]], "sh", ROOT, model })
      return "opencode"
    end,
    ready = { "MCP" },
    -- First start shows a "What's new" dialog that would swallow the prompt; Esc closes it.
    dismiss = { ["What's new"] = "\27" },
    -- No transcript file to read: the sent prompt shows in the chat. A short prefix survives line wrapping.
    seen = function(name, p)
      local _, n = L.screen(block(name)):gsub(p:sub(1, 24):gsub("%p", "%%%0"), "")
      return n
    end,
  },
  pi = {
    default = "openai/gpt-6-luna",
    start = function(name, model)
      local pkg = ROOT .. "/pkg/node_modules/@dibs.ai"
      return "pi --model " .. q(model) .. " --thinking low --session-dir " .. q(AG .. "/" .. name .. "-pi") .. " --no-extensions -e "
        .. q(os.getenv("PI_EXT") or pkg .. "/pi/index.ts") .. " --no-skills --skill " .. q(os.getenv("DIBS_SKILL") or pkg .. "/dibs/skills/dibs")
    end,
    -- Pi drops input typed before its TUI is up; the dibs panel shows once the extension has loaded.
    ready = { "Current tasks" },
    seen = function(name, p) return grepc(q(AG .. "/" .. name .. "-pi") .. "/*.jsonl", p:sub(1, 60)) end,
  },
}

-- "claude", "claude/<model>", "opencode", "opencode/<model>", or else a Pi model.
local function parse(model)
  local kind, rest = model:match("^(%w+)/?(.*)$")
  if kind == "claude" or kind == "opencode" then return kind, rest ~= "" and rest or kinds[kind].default end
  return "pi", model
end

-- Agent names: the bare files in agents/ (the rest are NAME.kind, NAME.start, NAME-pi and so on).
local function agents()
  local out = {}
  for _, f in ipairs(rex.json.decode(sh({ "sh", "-c", 'cd "$1" && ls | jq -Rsc "split(\\"\\n\\")[:-1]"', "sh", AG }))) do
    if not f:match("[%.%-]") then out[#out + 1] = f end
  end
  return out
end

local cmds = {}

function cmds.agent()
  local name = assert(a.name, "name=")
  local kind, model = parse(assert(a.model, "model="))
  write(AG .. "/" .. name .. ".start", now())
  write(AG .. "/" .. name .. ".kind", kind)
  local run = kinds[kind].start(name, model)
  local win, blk = L.tab(N .. "-" .. name, W, 'export PATH="$2"; . "$1/env.sh" && export DIBS_SESSION="$3" && exec ' .. run, ROOT, os.getenv("PATH"), name)
  write(AG .. "/" .. name, win .. " " .. blk)
  return win .. " " .. blk
end

-- Saves each agent's screen as evidence, so a failed run can be read after its tabs close.
function cmds.screens()
  for _, name in ipairs(agents()) do
    pcall(function() write(E .. "/" .. name .. ".screen.txt", L.screen(block(name)) .. "\n") end)
  end
end

-- Waits until the agent takes input, types the prompt, and resends it until it reaches the agent.
function cmds.say()
  local name, p = assert(a.name, "name="), assert(a.prompt, "prompt=")
  local k = kinds[read(AG .. "/" .. name .. ".kind") or "pi"]
  local blk = block(name)
  local ok, err = pcall(function()
    L.expect(blk, k.ready, 180, nil, k.dismiss)
    -- A popup can still be up once the ready text shows.
    for text, keys in pairs(k.dismiss or {}) do
      for _ = 1, 10 do
        if not L.screen(blk):find(text, 1, true) then break end
        L.write(blk, keys); rex.sleep(1)
      end
    end
    rex.sleep(1)
    local before = k.seen(name, p)
    for try = 1, 3 do
      L.type_line(blk, p)
      for _ = 1, 10 do rex.sleep(2); if k.seen(name, p) > before then return end end
      io.stderr:write("resending to " .. name .. " (" .. try .. ")\n")
    end
    error("prompt never reached " .. name, 0)
  end)
  if not ok then cmds.screens(); error(err, 0) end
  append(E .. "/prompts.log", now() .. " " .. name .. ": " .. p .. "\n")
end

function cmds.teardown()
  cmds.screens()
  for _, name in ipairs(agents()) do pcall(L.close, read(AG .. "/" .. name):match("^(%S+)")) end
  -- opencode's background service owns its MCP servers, so they outlive the tab. pkill exits 1 when there are none.
  rex.exec({ "pkill", "-f", "^node " .. ROOT:gsub("[%.%+%[%]%(%)]", "\\%0") .. "/bin/dibs mcp$" })
  L.trust("remove", ROOT)
end

return (cmds[a.cmd] or error("cmd=agent|say|screens|teardown", 0))()
