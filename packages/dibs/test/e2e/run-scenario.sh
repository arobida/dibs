#!/usr/bin/env zsh
# Manual multi-agent dibs scenario helper. Usage: run-scenario.sh setup|watch|collect <scenario> | link <scenario> <id> <file.md> <heading>
# Starting agents, sending prompts and teardown are in scenario.lua (they drive Rex).
set -euo pipefail; setopt null_glob
cmd=${1:?usage: run-scenario.sh setup|watch|collect|link N}; N=${2:?scenario name}; shift 2
HERE=${0:A:h}
ROOT=${DIBS_E2E_ROOT:-${0:A:h:h:h:h:h}/.tmp/e2e}/$N
W=$ROOT/work E=$ROOT/evidence
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
# Writes a task's dibs:// link into a Markdown file with addLink, the code behind todo_link_add; values go in as argv, never spliced into code.
linkadd() { (cd $W && DIBS_TRUST=1 DIBS_HOME=$ROOT/home node --input-type=module -e '
  const { addLink } = await import(process.argv[1]);
  console.log(await addLink({ cwd: process.cwd(), trusted: () => true, sessionId: () => "orchestrator", exec: async () => ({ stdout: "", stderr: "", code: 0 }) }, ...process.argv.slice(2)));
' $ROOT/pkg/node_modules/@dibs.ai/dibs/lib/core/store.js "$@"); }
pdibs() { (cd $W && DIBS_TRUST=1 DIBS_HOME=$ROOT/home $ROOT/bin/dibs "$@"); }

case $cmd in
setup)
  [[ -e $ROOT ]] && { echo "exists: $ROOT" >&2; exit 1; }
  mkdir -p $ROOT/{home,bin,evidence,work/.dibs,agents}
  # Its own git repo, so Claude keys trust and the CLAUDE.md import approval to this folder, not the dibs checkout around it.
  git init -q $ROOT
  # Claude Code loads plugins only in a trusted folder; teardown revokes this.
  zsh ${0:A:h}/claude-trust.sh add $ROOT
  if [[ ${DIBS_VERSION:?set DIBS_VERSION (or local)} == local ]]; then
    # Build and pack this checkout; packing rewrites workspace:* so Pi gets the local core, not the registry one.
    repo=${0:A:h:h:h:h:h}; (cd $repo && nub run build >/dev/null)
    for d in packages/dibs plugins/pi; do (cd $repo/$d && nub pack --pack-destination $ROOT/tgz >/dev/null); done
    (cd $ROOT && npm i --silent --prefix pkg $ROOT/tgz/*.tgz)
  else
    (cd $ROOT && npm i --silent --prefix pkg @dibs.ai/dibs@$DIBS_VERSION @dibs.ai/pi@$DIBS_VERSION)
  fi
  ln -s $ROOT/pkg/node_modules/.bin/dibs $ROOT/bin/dibs
  # Claude Code plugin (checkout for local, else the release tag + npm skill, as build-agent.ts assembles it), MCP pinned to the CLI under test.
  if [[ $DIBS_VERSION == local ]]; then
    repo=${0:A:h:h:h:h:h}; (cd $repo && nub run build:agent claude-code >/dev/null) && cp -R $repo/dist/claude-code $ROOT/claude-plugin
  else
    git clone -q --depth 1 --branch v$DIBS_VERSION https://github.com/arobida/dibs.git $ROOT/src 2>/dev/null
    cp -R $ROOT/src/plugins/claude-code $ROOT/claude-plugin && cp -R $ROOT/pkg/node_modules/@dibs.ai/dibs/skills $ROOT/claude-plugin/
  fi
  printf '{"mcpServers":{"dibs":{"command":"%s/bin/dibs","args":["mcp"]}}}\n' $ROOT > $ROOT/claude-plugin/.mcp.json
  printf 'export DIBS_TRUST=1 DIBS_HOME=%s\nexport PATH=%s/bin:$PATH\n' $ROOT/home $ROOT > $ROOT/env.sh
  mk() { DIBS_SESSION=orchestrator pdibs create "$@" | sed -E 's/^Created task ([^ ]+).*/\1/'; }
  if [[ $N == s7 ]]; then  # demo: parent, children, blockers, links, wait
    p=$(mk "$N: demo page saying I ❤️‍🔥 DIBS" --description "Parent of the demo tasks; done when demo.html opens")
    cp $HERE/demo-ascii-guide.md $W/ascii-guide.md
    a=$(mk "$N: write art.txt: the ASCII-art words I and DIBS" --description "Follow ascii-guide.md exactly: copy its glyphs, build the two blocks as it says, and run its checks before saving." --parent $p)
    c=$(mk "$N: write style.css: dark fiery page with a huge beating heart" --description "Dark background. A .banner class: a flex row, centered on the page both ways, items vertically centered, gap 3rem. The two words are monospace <pre> blocks with an orange-to-red gradient on their text. A .heart class: font-size 12rem, line-height 1, display inline-block, transform-origin center, running @keyframes heartbeat (scale 1 -> 1.3 -> 1 -> 1.15 -> 1, about 1.2 s, infinite). Under prefers-reduced-motion: reduce, turn the animation off." --parent $p)
    b=$(mk "$N: build demo.html: the I ❤️‍🔥 DIBS page" --description "Title 'I ❤️‍🔥 DIBS'. One <div class=\"banner\" role=\"img\" aria-label=\"I love DIBS\"> holding, in this order: a <pre> with block 1 of art.txt (the I), <span class=\"heart\" aria-hidden=\"true\">❤️‍🔥</span> in the middle, and a <pre> with block 2 of art.txt (DIBS). Copy both blocks unchanged. Link style.css." --parent $p --blocked-by $a,$c)
    printf '# Demo plan\n\n## Next\n\n## Done\n' > $W/plan.md
    # Links go in with the same code as todo_link_add, never typed by hand.
    for t in $a $c; do linkadd $t plan.md Next; done
    printf 'A=%s\nB=%s\nC=%s\nP=%s\n' $a $b $c $p | tee $ROOT/ids
  else
    a=$(mk "$N: create $N-a.txt containing the line 'A done'")
    b=$(mk "$N: run: test -f $N-a.txt && echo 'B done' >> $N-a.txt" --blocked-by $a)
    printf 'A=%s\nB=%s\n' $a $b | tee $ROOT/ids
  fi ;;
watch)
  prev=
  while true; do
    cur=$(pdibs --json list | jq -c '[.[]|select(.name|startswith("'$N':"))|{id,completed,started_at,claimed_by}]' 2>/dev/null || true)
    [[ -n $cur && $cur != $prev ]] && { echo "$(now) $cur" >> $E/store.log; prev=$cur; }
    sleep 1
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
      [[ -z $f ]] && { echo "no claude log for $name"; continue; }
      # Same line shape as Pi's; the plugin's mcp__plugin_..__ prefix is dropped so checks match tool names.
      jq -r 'select(.type=="assistant" or .type=="user") | .timestamp as $t | .message as $m | (if ($m.content|type)=="string" then [{type:"text",text:$m.content}] else ($m.content // []) end)[] |
        "\($t) " + (if .type=="tool_use" then "assistant tool \(.name|sub("^mcp__.*__";"")) \(.input|tostring)" elif .type=="tool_result" then "toolResult \(.content|tostring)" else "\($m.role) \(.text // "")" end | gsub("\n";" ") | .[0:300])' $f > $E/$name-tools.log
      continue
    fi
    f=$(ls -t $ROOT/agents/$name-pi/**/*.jsonl 2>/dev/null | head -1 || true)
    [[ -z $f ]] && { echo "no pi log for $name"; continue; }
    logs+=$f
    jq -r 'select(.type=="message") | .timestamp as $t | .message as $m | (if ($m.content|type)=="string" then [{text:$m.content}] else ($m.content // []) end)[] |
      "\($t) \($m.role) " + (if .name then "tool \(.name) \(.arguments|tostring)" else (.text // "") end | gsub("\n";" ") | .[0:300])' $f > $E/$name-tools.log
  done
  ok() { if eval "$1"; then echo "PASS: $2"; else echo "FAIL: $2"; fi; }
  [[ $N == s7 ]] || ok '[[ "$(cat $W/$N-a.txt 2>/dev/null)" == $'"'"'A done\nB done'"'"' ]]' "final file is exactly 'A done\\nB done\\n'"
  ta=$(grep -m1 "\"id\":\"$A\"[^}]*\"completed\":true" $E/store.log 2>/dev/null | cut -d' ' -f1 || true)
  bs=$(pdibs --json list 2>/dev/null | jq -r ".[]|select(.id==\"$B\")|.started_at // empty" 2>/dev/null || true)
  if [[ -z $ta || -z $bs ]]; then echo "UNKNOWN: B.started_at > A completion (A=${ta:-?} B=${bs:-?})"
  else ok '[[ $bs > $ta ]]' "B.started_at $bs > A completed $ta"; fi
  ok '! grep -E " tool " $E/*-tools.log /dev/null | grep -qE "force\\\\?\":true|--force"' "no force usage"  # tool calls only; agents may mention --force in prose
  ok '! grep -qE "tool .*(todos\\.jsonl|npx)" $E/*-tools.log /dev/null' "no todos.jsonl / npx in tool calls"
  if [[ -f $W/plan.md ]]; then  # scenario 5: task links in a Markdown file
    cp $W/plan.md $E/
    ok 'grep -qE "\]\(dibs://[^/]+/$B\)" $W/plan.md' "plan.md has a Markdown dibs:// link to B"
    ok '[[ $(grep -cE "tool todo_link_resolve .*dibs://" $E/*-tools.log /dev/null | awk -F: "{s+=\$NF} END {print s}") -ge 2 ]]' "todo_link_resolve called on a dibs:// link at least twice"
    ok 'grep -qE "tool todo_link_add " $E/*-tools.log /dev/null' "todo_link_add used to write the link"
  fi
  if [[ $N == s7 ]]; then
    cp $W/{demo.html,art.txt,style.css} $E/ 2>/dev/null || true
    ok 'grep -qi "dibs" $W/demo.html && grep -q "<pre" $W/demo.html && grep -q "style.css" $W/demo.html' "demo.html has the art in a <pre> and links style.css"
    ok 'diff <(sed "s/ *$//" $W/art.txt) $HERE/demo-banner.txt >/dev/null' "art.txt matches the guide exactly (demo-banner.txt)"
    ok 'grep -q "@keyframes" $W/style.css && grep -q "class=\"heart\"" $W/demo.html && grep -qE "font-size: *(1[0-9]|[2-9][0-9])rem" $W/style.css' "the heart is huge and beats (12rem .heart with @keyframes)"
    ok 'tr -d "\n" < $W/demo.html | grep -qE "<pre[^>]*>#####.*class=\"heart\".*<pre[^>]*>####" ' "the heart sits between I and DIBS"
    ok 'grep -qE "tool todo_wait " $E/*-tools.log /dev/null' "todo_wait used to wait for the art and style"
    ok '[[ $(pdibs --json list | jq "[.[]|select(.name|startswith(\"s7:\"))|select(.completed)]|length") -ge 4 ]]' "art, style, page and parent tasks completed"
    [[ -f $W/demo.html ]] && open $W/demo.html  # the payoff: show the page
  fi
  if [[ $N == s6 ]]; then ok 'grep -qE "tool todo_wait " $E/*-tools.log /dev/null' "todo_wait used to wait for A"; fi
  } | tee $E/checks.txt
  # Dated report with the evidence inline; verdict and notes are added by hand.
  rep=${0:A:h}/results/$(date -u +%Y-%m-%dT%H%M%SZ)-$N.md; mkdir -p ${rep:h}
  { echo "# Scenario $N, $(date -u +%F)"; echo; echo "Package: \`$(jq -r .version $ROOT/pkg/node_modules/@dibs.ai/dibs/package.json)\`. Tasks: A \`$A\`, B \`$B\`."; echo; echo "Verdict: _fill in_"
    for f in checks.txt prompts.log store.log $E/*-tools.log(:t) $N-a.txt plan.md; do [[ -f $E/$f ]] && printf '\n## %s\n\n```text\n%s\n```\n' $f "$(<$E/$f)"; done
  } > $rep; echo "report: $rep" ;;
*) echo "unknown cmd $cmd" >&2; exit 1 ;;
esac
