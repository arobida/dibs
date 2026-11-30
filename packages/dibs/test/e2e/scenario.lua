-- Drives the agents of a multi-agent scenario in tabs of the caller's Rex session.
-- run-scenario.sh does setup, watch and collect; this does the Rex parts:
--   rex do scenario.lua cmd=agent n=<scenario> name=<NAME> model=<pi model | claude/<model>>
--   rex do scenario.lua cmd=say n=<scenario> name=<NAME> prompt="<text>"
--   rex do scenario.lua cmd=teardown n=<scenario>
local L = require("lib")
local sh = L.sh
local a = rex.args
local N = assert(a.n, "n=<scenario> required")
local ROOT = (os.getenv("DIBS_E2E_ROOT") or L.root .. "/.tmp/e2e") .. "/" .. N
local W, AG = ROOT .. "/work", ROOT .. "/agents"
local now = function() return os.date("!%Y-%m-%dT%H:%M:%SZ") end
local function read(p) local f = io.open(p); if not f then return nil end; local s = f:read("*a"); f:close(); return (s:gsub("%s+$", "")) end
local function write(p, s) local f = assert(io.open(p, "w")); f:write(s); f:close() end
local function append(p, s) local f = assert(io.open(p, "a")); f:write(s); f:close() end
local function q(s) return "'" .. s:gsub("'", "'\\''") .. "'" end

local cmds = {}

function cmds.agent()
  local name, model = assert(a.name, "name="), assert(a.model, "model=")
  local pkg = ROOT .. "/pkg/node_modules/@dibs.ai"
  local run
  write(AG .. "/" .. name .. ".start", now())
  if model:match("^claude/") then
    -- Claude Code worker: plugin from setup, transcript found by session id. User settings (hooks) are
    -- skipped like Pi's --no-extensions; full Bash like Pi; anything else is denied, not prompted.
    local uuid = sh({ "uuidgen" }):lower()
    write(AG .. "/" .. name .. ".claude", uuid)
    run = "claude --model " .. model:sub(8) .. " --effort low --session-id " .. uuid .. " --plugin-dir " .. q(ROOT .. "/claude-plugin")
      .. " --setting-sources project,local --permission-mode dontAsk --allowedTools mcp__plugin_dibs_dibs Read Write Edit Bash"
  else
    run = "pi --model " .. model .. " --thinking low --session-dir " .. q(AG .. "/" .. name .. "-pi") .. " --no-extensions -e "
      .. q(os.getenv("PI_EXT") or pkg .. "/pi/index.ts") .. " --no-skills --skill " .. q(os.getenv("DIBS_SKILL") or pkg .. "/dibs/skills/dibs")
  end
  local win, blk = L.tab(N .. "-" .. name, W, 'export PATH="$2"; . "$1/env.sh" && export DIBS_SESSION="$3" && exec ' .. run, ROOT, os.getenv("PATH"), name)
  write(AG .. "/" .. name, win .. " " .. blk)
  return win .. " " .. blk
end

-- Claude Code can drop input sent before or just after its prompt footer shows,
-- so for Claude the prompt is resent until it reaches the transcript.
function cmds.say()
  local name, p = assert(a.name, "name="), assert(a.prompt, "prompt=")
  local blk = assert(read(AG .. "/" .. name), "no agent " .. name):match(" (%S+)$")
  local uuid = read(AG .. "/" .. name .. ".claude")
  local function seen()
    local r = rex.exec({ "sh", "-c", 'cat "$HOME"/.claude/projects/*/"$1".jsonl 2>/dev/null | grep -cF -- "$2"', "sh", uuid, p:sub(1, 60) })
    return tonumber(r and r.stdout:match("%d+")) or 0
  end
  local before = 0
  if uuid then
    L.expect(blk, { "don't ask on" }, 180)
    rex.sleep(2)
    before = seen()
  end
  for try = 1, 3 do
    L.type_line(blk, p)
    if not uuid then break end
    local got = false
    for _ = 1, 10 do rex.sleep(2); if seen() > before then got = true; break end end
    if got then break end
    if try == 3 then error("prompt never reached " .. name .. "'s transcript", 0) end
    io.stderr:write("resending to " .. name .. " (" .. try .. ")\n")
  end
  append(ROOT .. "/evidence/prompts.log", now() .. " " .. name .. ": " .. p .. "\n")
end

function cmds.teardown()
  for _, f in ipairs(rex.json.decode(sh({ "sh", "-c", 'cd "$1" && ls | jq -Rsc "split(\\"\\n\\")[:-1]"', "sh", AG }))) do
    if not f:match("%.") and not f:match("%-pi$") then pcall(L.close, read(AG .. "/" .. f):match("^(%S+)")) end
  end
  L.trust("remove", ROOT)
end

return (cmds[a.cmd] or error("cmd=agent|say|teardown", 0))()
