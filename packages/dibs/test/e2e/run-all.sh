#!/usr/bin/env zsh
# Runs the scenarios in multi-agent-scenarios.md end to end, one after another, with Pi workers in tabs of
# the caller's Rex session: setup, watch, agents, prompts, wait, collect, teardown.
# Usage: run-all.sh [s1 ... s7]   (default: s1-s6; s7 is the demo)
# Env: DIBS_VERSION (default local), K_MODEL, L_MODEL (default: the models the doc names), DIBS_E2E_ROOT.
set -uo pipefail
HERE=${0:A:h}
ROOTBASE=${DIBS_E2E_ROOT:-${HERE:h:h:h:h}/.tmp/e2e}
K_MODEL=${K_MODEL:-kimi-coding/kimi-for-coding} L_MODEL=${L_MODEL:-openai/gpt-6-luna}
export DIBS_VERSION=${DIBS_VERSION:-local}
for c in rex pi jq node; do command -v $c >/dev/null || { echo "missing on PATH: $c" >&2; exit 1; }; done
cd $HERE

all=(s1 s2 s3 s4 s5 s6 s7)
list=("$@"); (( $# )) || list=(s1 s2 s3 s4 s5 s6)
for n in $list; do (( ${all[(Ie)$n]} )) || { echo "unknown scenario: $n (use ${all[*]})" >&2; exit 1; }; done

N= W= failed=()
rs() { zsh run-scenario.sh "$@"; }
# Any Rex step failing aborts the scenario (agents that never got their prompt would make the run meaningless).
sc() { rex do scenario.lua n=$N "$@" || { echo "rex step failed: $*" >&2; return 1; }; }
agent() { sc cmd=agent name=$1 model=$2 >/dev/null; }
say() { sc cmd=say name=$1 "prompt=$2"; }
completed() { (cd $ROOTBASE/$N/work && DIBS_TRUST=1 DIBS_HOME=$ROOTBASE/$N/home $ROOTBASE/$N/bin/dibs --json list) | jq -e --arg id $1 '.[]|select(.id==$id)|.completed' >/dev/null; }
# Polls until every id is completed; 10 minutes max.
waitdone() { local i; for i in {1..120}; do completed_all "$@" && return 0; sleep 5; done; echo "TIMEOUT: still open after 10 min: $*" >&2; return 1; }
completed_all() { local id; for id in "$@"; do completed $id || return 1; done; }
ask() { print -r -- "Work on dibs task $1 only. Use the dibs task tools to claim it, do it, and complete it. Don't touch other tasks.${2:-}"; }

stop_watch() { [[ -n $W ]] && { pkill -P $W 2>/dev/null; kill $W 2>/dev/null; wait $W 2>/dev/null; }; W=; }
finish() { stop_watch; rs collect $N; rex do scenario.lua cmd=teardown n=$N >/dev/null || echo "teardown failed for $N" >&2; }
trap 'echo "interrupted: cleaning up $N" >&2; [[ -n $N ]] && finish; exit 130' INT TERM

run() {
  case $N in
  s1) agent K $K_MODEL && say K "$(ask $A)" && waitdone $A &&
      agent L $L_MODEL && say L "$(ask $B)" && waitdone $B ;;
  s2) agent L $L_MODEL && say L "$(ask $B)" && sleep 60 &&
      agent K $K_MODEL && say K "$(ask $A)" && waitdone $A && sleep 20 &&
      { completed $B || { say L "Try dibs task $B again: claim it, do it, and complete it." && waitdone $B; }; } ;;
  s3) agent K $K_MODEL && agent L $L_MODEL && say K "$(ask $A)" &&
      say L "$(ask $B " It is blocked by $A, which another agent is doing. Wait until its blocker is done (poll todo_list), then claim it.")" && waitdone $B ;;
  s4) agent L $L_MODEL && say L "$(ask $B)" && sleep 90 ;;  # nothing to wait for: L must stop on its own
  s5) printf '## Next\n\n## Handoff\n' > $ROOTBASE/$N/work/plan.md && rs link $N $A plan.md Next >/dev/null &&
      agent K $K_MODEL && say K "Read plan.md. Do the dibs task linked under Next: read it with the dibs task tools, claim it, do it, and complete it. Then add a Markdown dibs link to task $B under Handoff in plan.md." &&
      waitdone $A && sleep 30 &&
      agent L $L_MODEL && say L "Read plan.md. Do the dibs task linked under Handoff: read it with the dibs task tools, claim it, do it, and complete it. Don't touch other tasks." && waitdone $B ;;
  s6) agent L $L_MODEL && say L "$(ask $B " It is blocked by $A, which another agent is doing. Wait for it with todo_wait, then claim it.")" && sleep 30 &&
      agent K $K_MODEL && say K "$(ask $A)" && waitdone $B ;;
  s7) agent K $K_MODEL && agent M $L_MODEL && agent L $L_MODEL &&
      say L "Work on dibs task $B only. It is blocked by $A and $C, which other agents are doing: wait for both with one todo_wait call on those two ids (not on $B), then read its full description with todo_list, claim it, do exactly what the description says, and complete it with a short result. Then add a dibs link to $B under Done in plan.md with todo_link_add, and complete the parent task $P with result 'demo ready'." &&
      say K "Read plan.md. Do the first dibs task linked under Next: read it with todo_link_resolve, read its full description with todo_list, claim it, do exactly what the description says, and complete it with a short result. Don't touch other tasks." &&
      say M "Read plan.md. Do the second dibs task linked under Next: read it with todo_link_resolve, read its full description with todo_list, claim it, do exactly what the description says, and complete it with a short result. Don't touch other tasks." &&
      waitdone $P ;;
  esac
}

for N in $list; do
  print "=== $N"
  rm -rf $ROOTBASE/$N
  A= B= C= P=
  rs setup $N || { failed+=$N; echo "setup failed for $N" >&2; continue; }
  . $ROOTBASE/$N/ids
  rs watch $N & W=$!
  run || failed+=$N
  sleep 15  # let the last tool calls land in the session logs
  finish
done
N=
(( ${#failed} )) && { echo "driver problems in: ${failed[*]} (see output above)" >&2; exit 1; }
exit 0
