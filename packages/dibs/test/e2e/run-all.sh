#!/usr/bin/env zsh
# Runs the scenarios in multi-agent-scenarios.md end to end, one after another, with Pi workers in tabs of
# the caller's Rex session: setup, watch, agents, prompts, wait, collect, teardown.
# Usage: run-all.sh [s1 ... s7]   (default: s1-s6; s7 is the demo)
# Env: DIBS_VERSION (default local), K_MODEL, L_MODEL (default: the models the doc names), DIBS_E2E_ROOT (default $DIBS_DEV_DIR/e2e), DIBS_DEV_DIR (default ../dibs-dev).
set -uo pipefail
HERE=${0:A:h}
ROOTBASE=${DIBS_E2E_ROOT:-${DIBS_DEV_DIR:-${HERE:h:h:h:h:h}/dibs-dev}/e2e}
K_MODEL=${K_MODEL:-openai/gpt-6-luna} L_MODEL=${L_MODEL:-openai/gpt-6-luna}
export DIBS_VERSION=${DIBS_VERSION:-local}
for c in rex pi jq node; do command -v $c >/dev/null || { echo "missing on PATH: $c" >&2; exit 1; }; done
cd $HERE

all=(s1 s2 s3 s4 s5 s6 s7)
list=("$@"); (( $# )) || list=(s1 s2 s3 s4 s5 s6)
for n in $list; do (( ${all[(Ie)$n]} )) || { echo "unknown scenario: $n (use ${all[*]})" >&2; exit 1; }; done

N= W= failed=() unsure=()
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
# Returns collect's status; teardown runs either way.
finish() { local rc; stop_watch; rex do scenario.lua n=$N cmd=screens >/dev/null 2>&1; rs collect $N; rc=$?; rex do scenario.lua cmd=teardown n=$N >/dev/null || echo "teardown failed for $N" >&2; return $rc; }
# Returns 0 when the scenario passes. Fails on a non-zero finish, a missing or empty checks.txt, or a FAIL line. UNSURE does not fail.
verdict() {
  (( $1 == 0 )) || return 1
  [[ -s $2 ]] || return 1
  grep -q '^FAIL' $2 && return 1
  return 0
}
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
      say L "$(jq -r .prompts.L $ROOTBASE/$N/demo.json)" &&
      say K "$(jq -r .prompts.K $ROOTBASE/$N/demo.json)" &&
      say M "$(jq -r .prompts.M $ROOTBASE/$N/demo.json)" &&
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
  finish; frc=$?
  verdict $frc $ROOTBASE/$N/evidence/checks.txt || failed+=$N
  for l in ${(f)"$(grep '^UNSURE' $ROOTBASE/$N/evidence/checks.txt 2>/dev/null)"}; do unsure+=("$N: $l"); done
done
N=
(( ${#unsure} )) && { echo "UNSURE lines (not failures; check by hand):" >&2; printf '%s\n' "${unsure[@]}" >&2; }
(( ${#failed} )) && { echo "failed checks or driver problems in: ${(u)failed[*]} (see output above and evidence/checks.txt)" >&2; exit 1; }
exit 0
