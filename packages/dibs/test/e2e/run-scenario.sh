#!/usr/bin/env zsh
# Manual multi-agent dibs scenario helper. Usage: run-scenario.sh setup|watch|collect <scenario> | link <scenario> <id> <file.md> <heading>
# Starting agents, sending prompts and teardown are in scenario.lua (they drive Rex).
set -euo pipefail; setopt null_glob
cmd=${1:?usage: run-scenario.sh setup|watch|collect|link N}; N=${2:?scenario name}; shift 2
HERE=${0:A:h}
DEV=${DIBS_DEV_DIR:-${0:A:h:h:h:h:h:h}/dibs-dev}  # dedicated testing directory, next to the checkout
ROOT=${DIBS_E2E_ROOT:-$DEV/e2e}/$N
W=$ROOT/work E=$ROOT/evidence
# UTC with milliseconds, the same shape as dibs's started_at, so the two compare as strings.
zmodload zsh/datetime
now() { local t=$EPOCHREALTIME s; TZ=UTC strftime -s s %Y-%m-%dT%H:%M:%S ${t%.*}; print -r -- "$s.${${t#*.}[1,3]}Z"; }
# Writes a task's dibs:// link into a Markdown file with addLink, the code behind todo_link_add; values go in as argv, never spliced into code.
linkadd() { (cd $W && DIBS_TRUST=1 DIBS_HOME=$ROOT/home node --input-type=module -e '
  const { addLink } = await import(process.argv[1]);
  console.log(await addLink({ cwd: process.cwd(), trusted: () => true, sessionId: () => "orchestrator", exec: async () => ({ stdout: "", stderr: "", code: 0 }) }, ...process.argv.slice(2)));
' $ROOT/pkg/node_modules/@dibs.ai/dibs/lib/core/store.js "$@"); }
pdibs() { (cd $W && DIBS_TRUST=1 DIBS_HOME=$ROOT/home $ROOT/bin/dibs "$@"); }

case $cmd in
setup)
  [[ -e $ROOT ]] && { echo "exists: $ROOT" >&2; exit 1; }
  mkdir -p $ROOT/{home,bin,evidence,agents}
  [[ $N == s7 ]] || mkdir -p $W/.dibs  # s7: dibs demo creates the work folder
  # Its own git repo, so Claude keys trust and the CLAUDE.md import approval to this folder, not the dibs checkout around it.
  git init -q $ROOT
  # Claude Code loads plugins only in a trusted folder; teardown revokes this.
  zsh ${0:A:h}/claude-trust.sh add $ROOT
  if [[ ${DIBS_VERSION:?set DIBS_VERSION (or local)} == local ]]; then
    # Build and pack this checkout; packing rewrites workspace:* so Pi gets the local core, not the registry one.
    repo=${0:A:h:h:h:h:h}; (cd $repo && vp run build >/dev/null)
    for d in packages/dibs plugins/pi; do (cd $repo/$d && pnpm pack --pack-destination $ROOT/tgz >/dev/null); done
    (cd $ROOT && npm i --silent --prefix pkg $ROOT/tgz/*.tgz)
  else
    (cd $ROOT && npm i --silent --prefix pkg @dibs.ai/dibs@$DIBS_VERSION @dibs.ai/pi@$DIBS_VERSION)
  fi
  ln -s $ROOT/pkg/node_modules/.bin/dibs $ROOT/bin/dibs
  # Claude Code plugin (checkout for local, else the release tag + npm skill, as build-agent.ts assembles it), MCP pinned to the CLI under test.
  if [[ $DIBS_VERSION == local ]]; then
    repo=${0:A:h:h:h:h:h}; (cd $repo && vp run build:agent claude-code >/dev/null) && cp -R $repo/dist/claude-code $ROOT/claude-plugin
  else
    git clone -q --depth 1 --branch v$DIBS_VERSION https://github.com/arobida/dibs.git $ROOT/src 2>/dev/null
    cp -R $ROOT/src/plugins/claude-code $ROOT/claude-plugin && cp -R $ROOT/pkg/node_modules/@dibs.ai/dibs/skills $ROOT/claude-plugin/
  fi
  printf '{"mcpServers":{"dibs":{"command":"%s/bin/dibs","args":["mcp"]}}}\n' $ROOT > $ROOT/claude-plugin/.mcp.json
  # The session hook too: @latest may lack the command under test.
  sed -i '' "s#npx -y @dibs.ai/dibs@latest#$ROOT/bin/dibs#" $ROOT/claude-plugin/hooks/hooks.json
  printf 'export DIBS_TRUST=1 DIBS_HOME=%s\nexport PATH=%s/bin:$PATH\n' $ROOT/home $ROOT > $ROOT/env.sh
  mk() { DIBS_SESSION=orchestrator pdibs create "$@" | sed -E 's/^Created task ([^ ]+).*/\1/'; }
  if [[ $N == s7 ]]; then  # demo: dibs demo makes the work folder, tasks, plan.md and links, and prints the prompts
    (cd $ROOT && DIBS_HOME=$ROOT/home $ROOT/bin/dibs demo --agents 3 --dir $W --json) > $ROOT/demo.json
    jq -r '.ids|"A=\(.A)\nB=\(.B)\nC=\(.C)\nP=\(.P)"' $ROOT/demo.json | tee $ROOT/ids
  else
    a=$(mk "$N: create $N-a.txt containing the line 'A done'")
    b=$(mk "$N: run: test -f $N-a.txt && echo 'B done' >> $N-a.txt" --blocked-by $a)
    printf 'A=%s\nB=%s\n' $a $b | tee $ROOT/ids
  fi ;;
watch)
  prev=
  while true; do
    cur=$(pdibs --json list | jq -c --argjson ids "$(cut -d= -f2 $ROOT/ids | jq -R . | jq -sc .)" '[.[]|select(.id as $i|$ids|index($i))|{id,completed,started_at,claimed_by}]' 2>/dev/null || true)
    [[ -n $cur && $cur != $prev ]] && { echo "$(now) $cur" >> $E/store.log; prev=$cur; }
    sleep 0.5
  done ;;
link)  # link <id> <file.md> <heading>
  linkadd "$@" ;;
collect)
  . $ROOT/ids
  {
  cp $W/$N-a.txt $E/ 2>/dev/null || true
  logs=()
  for m in $ROOT/agents/*.start; do
    name=${m:t:r}
    if [[ -f $ROOT/agents/$name.claude ]]; then
      f=$(find ~/.claude/projects -name "$(<$ROOT/agents/$name.claude).jsonl" 2>/dev/null | head -1)
      [[ -z $f ]] && { echo "FAIL: no claude log for $name"; continue; }
      # Same line shape as Pi's; the plugin's mcp__plugin_..__ prefix is dropped so checks match tool names.
      jq -r 'select(.type=="assistant" or .type=="user") | .timestamp as $t | .message as $m | (if ($m.content|type)=="string" then [{type:"text",text:$m.content}] else ($m.content // []) end)[] |
        "\($t) " + (if .type=="tool_use" then "assistant tool \(.name|sub("^mcp__.*__";"")) \(.input|tostring)" elif .type=="tool_result" then "toolResult \(.content|tostring)" else "\($m.role) \(.text // "")" end | gsub("\n";" ") | .[0:1000])' $f > $E/$name-tools.log
      continue
    fi
    if [[ "$(cat $ROOT/agents/$name.kind 2>/dev/null)" == opencode ]]; then
      node $HERE/opencode-log.mjs $W $name $E/prompts.log > $E/$name-tools.log || { rm -f $E/$name-tools.log; echo "FAIL: no opencode log for $name"; }
      continue
    fi
    f=($ROOT/agents/$name-pi/**/*.jsonl(om[1]))  # not ls: with no match, null_glob would make it list the current folder
    [[ -z $f ]] && { echo "FAIL: no pi log for $name"; continue; }
    logs+=$f
    jq -r 'select(.type=="message") | .timestamp as $t | .message as $m | (if ($m.content|type)=="string" then [{text:$m.content}] else ($m.content // []) end)[] |
      "\($t) \($m.role) " + (if .name then "tool \(.name) \(.arguments|tostring)" else (.text // "") end | gsub("\n";" ") | .[0:1000])' $f > $E/$name-tools.log
  done
  ok() { if eval "$1"; then echo "PASS: $2"; else echo "FAIL: $2"; fi; }
  if [[ $N == s4 ]]; then  # no agent K: A stays open and B must never start
    ok '[[ ! -s $W/$N-a.txt ]]' "no work file (B not done)"
    ok '[[ -z $(pdibs --json list | jq -r ".[]|select(.id==\"$B\")|.started_at // empty") ]]' "B never started"
  else
    [[ $N == s7 ]] || ok '[[ "$(cat $W/$N-a.txt 2>/dev/null)" == $'"'"'A done\nB done'"'"' ]]' "final file is exactly 'A done\\nB done\\n'"
  # dibs keeps no completion time, so A completed between the last poll that saw it open (lo) and the first that saw it done (hi).
  hi=$(grep -m1 "\"id\":\"$A\"[^}]*\"completed\":true" $E/store.log 2>/dev/null | cut -d' ' -f1 || true)
  lo=$(grep "\"id\":\"$A\"[^}]*\"completed\":false" $E/store.log 2>/dev/null | tail -1 | cut -d' ' -f1 || true)
  bs=$(pdibs --json list 2>/dev/null | jq -r ".[]|select(.id==\"$B\")|.started_at // empty" 2>/dev/null || true)
  if [[ -z $hi || -z $bs ]]; then echo "FAIL: B.started_at after A completed (A seen done ${hi:-never}, B started ${bs:-never})"
  elif [[ ! $bs < $hi ]]; then echo "PASS: B.started_at $bs >= A seen done $hi"
  elif [[ -n $lo && ! $bs > $lo ]]; then echo "FAIL: B.started_at $bs <= A last seen open $lo"
  else echo "UNSURE: B.started_at $bs is between A last seen open ${lo:-?} and seen done $hi"; fi
  fi
  tl=($E/*-tools.log) st=($ROOT/agents/*.start)  # null_glob: empty when none
  ok '(( ${#tl} > 0 && ${#tl} >= ${#st} ))' "a tool log for every agent (${#tl} of ${#st})"  # else the checks below pass on nothing
  ok '! grep -E " tool " $E/*-tools.log /dev/null | grep -qE "force\\\\?\":true|--force"' "no force usage"  # tool calls only; agents may mention --force in prose
  ok '! grep -qE "tool .*(todos\\.jsonl|npx)" $E/*-tools.log /dev/null' "no todos.jsonl / npx in tool calls"
  if [[ -f $W/plan.md ]]; then  # scenario 5: task links in a Markdown file
    cp $W/plan.md $E/
    ok 'grep -qE "\]\(dibs://[^/]+/$B\)" $W/plan.md' "plan.md has a Markdown dibs:// link to B"
    ok '[[ $(grep -cE "tool (todo_link_resolve|(Bash|bash|shell) .*dibs( --json)? resolve) .*dibs://" $E/*-tools.log /dev/null | awk -F: "{s+=\$NF} END {print s}") -ge 2 ]]' "dibs:// links read with todo_link_resolve or dibs resolve at least twice"
    ok 'grep -qE "tool (todo_link_add .*$B|(Bash|bash|shell) .*dibs( --json)? link (--id )?$B)" $E/*-tools.log /dev/null' "link to B made with todo_link_add or dibs link, not typed by hand"
  fi
  if [[ $N == s7 ]]; then
    cp $W/{demo.html,art.txt,style.css} $E/ 2>/dev/null || true
    ok 'grep -qi "dibs" $W/demo.html && grep -q "<pre" $W/demo.html && grep -q "style.css" $W/demo.html' "demo.html has the art in a <pre> and links style.css"
    ok 'diff <(sed "s/ *$//" $W/art.txt) $HERE/../../demo/demo-banner.txt >/dev/null' "art.txt matches the guide exactly (demo-banner.txt)"
    ok 'grep -q "@keyframes" $W/style.css && grep -q "class=\"heart\"" $W/demo.html && grep -qE "font-size: *(1[0-9]|[2-9][0-9])rem" $W/style.css' "the heart is huge and beats (12rem .heart with @keyframes)"
    ok 'tr -d "\n" < $W/demo.html | grep -qE "<pre[^>]*>#####.*class=\"heart\".*<pre[^>]*>####" ' "the heart sits between I and DIBS"
    ok 'grep -qE "tool todo_wait " $E/*-tools.log /dev/null' "todo_wait used to wait for the art and style"
    ok '[[ $(pdibs --json list | jq "[.[]|select(.id==\"$A\" or .id==\"$B\" or .id==\"$C\" or .id==\"$P\")|select(.completed)]|length") -ge 4 ]]' "art, style, page and parent tasks completed"
    [[ -f $W/demo.html ]] && open $W/demo.html  # the payoff: show the page
  fi
  if [[ $N == s6 ]]; then ok 'grep -qE "tool todo_wait " $E/*-tools.log /dev/null' "todo_wait used to wait for A"; fi
  } | tee $E/checks.txt
  # Dated report with the evidence inline; verdict and notes are added by hand.
  rep=$DEV/results/$(jq -r .version $ROOT/pkg/node_modules/@dibs.ai/dibs/package.json)/$(date -u +%Y-%m-%dT%H%M%SZ)-$N.md; mkdir -p ${rep:h}
  { echo "# Scenario $N, $(date -u +%F)"; echo; echo "Package: \`$(jq -r .version $ROOT/pkg/node_modules/@dibs.ai/dibs/package.json)\`. Tasks: A \`$A\`, B \`$B\`."; echo; echo "Verdict: _fill in_"
    for f in checks.txt prompts.log store.log $E/*-tools.log(:t) $N-a.txt plan.md; do [[ -f $E/$f ]] && printf '\n## %s\n\n```text\n%s\n```\n' $f "$(<$E/$f)"; done
  } > $rep; echo "report: $rep" ;;
*) echo "unknown cmd $cmd" >&2; exit 1 ;;
esac
