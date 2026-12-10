-- Shared helpers for the Rex-driven e2e scripts (panel.lua, scenario.lua). Load with require("lib").
local M = { TERM = "com.superlogical.terminal" }

function M.sh(argv, opts)
  local r, err = rex.exec(argv, opts)
  if not r then error(err, 0) end
  if not r.ok then error(table.concat(argv, " ") .. ": " .. r.stderr .. r.stdout, 0) end
  return (r.stdout:gsub("%s+$", ""))
end

-- From this file's location, not the caller's cwd: rex do runs in the caller's folder, which may be
-- outside any repo or inside a scenario folder that has its own git repo.
M.here = debug.getinfo(1, "S").source:gsub("^@", ""):gsub("/[^/]+$", "")
M.root = M.sh({ "git", "-C", M.here, "rev-parse", "--show-toplevel" })
-- Dedicated testing directory next to the checkout; Claude Code already trusts it.
M.dev = os.getenv("DIBS_DEV_DIR") or M.root:gsub("/[^/]+$", "") .. "/dibs-dev"
-- The caller's session: every agent opens as a tab next to whoever ran the script.
M.sid = rex.json.decode(M.sh({ "rex", "whoami", "--json" })).session_id

-- Makes dir a test folder Claude Code and dibs treat as its own project, with no prompts:
-- a .dibs marker so dibs never falls through to the checkout's store, and its own git repo so
-- Claude keys trust and the CLAUDE.md import approval (granted by claude-trust.sh) to this folder.
function M.isolate(dir)
  M.sh({ "mkdir", "-p", dir .. "/.dibs" })
  M.sh({ "git", "init", "-q", dir })
end

function M.trust(cmd, dir) return M.sh({ "zsh", M.here .. "/claude-trust.sh", cmd, dir }) end

-- Opens a tab running sh -c script with argv; returns window and block ids.
function M.tab(label, cwd, script, ...)
  local w, err = rex.session.new_window {
    session_id = M.sid,
    window_label = label,
    layout = rex.layout.block {
      flavor = M.TERM .. ".shell",
      options = { cwd = cwd, command = { "sh", "-c", script, "sh", ... }, exit = { on_completion = false } },
    },
  }
  if err then error(err, 0) end
  return w.window_id, w.block_ids[1]
end

function M.close(window_id) rex.call("session.close_window", { session_id = M.sid, window_id = window_id }) end

function M.screen(block_id)
  local r = rex.block.call(M.TERM, "format", { session_id = M.sid, block_id = block_id, trim = true })
  return r and r.content or ""
end

function M.write(block_id, data) rex.block.call(M.TERM, "write", { session_id = M.sid, block_id = block_id, data = data }) end

function M.type_line(block_id, text)
  M.write(block_id, text)
  rex.sleep(0.5) -- let autocomplete settle before Enter
  M.write(block_id, "\r")
end

-- Poll the screen until every plain-text needle shows; a "fail" pattern aborts at once,
-- a "dismiss" pattern gets its keys written (e.g. Esc to close a startup popup).
function M.expect(block_id, needles, timeout, fail, dismiss)
  local deadline, s = os.time() + timeout, ""
  repeat
    s = M.screen(block_id)
    for p, keys in pairs(dismiss or {}) do
      if s:find(p, 1, true) then M.write(block_id, keys) end
    end
    for p, why in pairs(fail or {}) do
      if s:find(p, 1, true) then error({ error = why, screen = s }, 0) end
    end
    local all = true
    for _, n in ipairs(needles) do
      if not s:find(n, 1, true) then all = false end
    end
    if all then return end
    rex.sleep(0.5)
  until os.time() > deadline
  error({ want = needles, screen = s }, 0)
end

return M
