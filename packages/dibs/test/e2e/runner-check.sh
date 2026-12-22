#!/usr/bin/env zsh
# Self-check for the verdict and finish logic in run-all.sh and the agent logs of run-scenario.sh collect. No Rex, no agents.
set -uo pipefail
HERE=${0:A:h}
eval "$(sed -n '/^stop_watch()/p;/^finish()/p;/^verdict()/,/^}/p' $HERE/run-all.sh)"

d=$(mktemp -d); trap 'rm -rf $d' EXIT
fails=0
report() { if [[ $2 == yes ]]; then print "ok: $1"; else print "FAIL: $1"; fails=$((fails+1)); fi; }
# expect_failed NAME RC FILE: verdict must fail the scenario
expect_failed() { verdict $2 $3 && report "$1" no || report "$1" yes; }
expect_passed() { verdict $2 $3 && report "$1" yes || report "$1" no; }

print -r -- 'PASS: first' > $d/partial
expect_failed "(a) rc=1 with partial checks.txt" 1 $d/partial
expect_failed "(b) rc=1 and no checks.txt" 1 $d/missing
print -r -- $'PASS: a\nFAIL: b' > $d/fail
expect_failed "(c) rc=0 with a FAIL line" 0 $d/fail
print -r -- $'PASS: a\nPASS: b' > $d/pass
expect_passed "(d) rc=0 all PASS" 0 $d/pass
: > $d/empty
expect_failed "(e) rc=0 empty checks.txt" 0 $d/empty
print -r -- $'PASS: a\nUNSURE: b' > $d/unsure
expect_passed "(f) rc=0 with UNSURE only" 0 $d/unsure

# finish: collect fails, teardown must still run and finish must return non-zero
rs() { return 1; }
rex() { print -r -- "$*" >> $d/rex.log; }
N=s9; W=
finish; frc=$?
(( frc != 0 )) && report "finish returns collect's status" yes || report "finish returns collect's status" no
grep -q 'cmd=teardown' $d/rex.log 2>/dev/null && report "finish still runs teardown" yes || report "finish still runs teardown" no

# collect: K is an opencode agent whose subagent calls dibs through `execute`; L is a Pi agent that left no log
r=$d/e2e/s1; mkdir -p $r/{agents,evidence,work/subdir}
print 'A=a\nB=b' > $r/ids
print -n opencode > $r/agents/K.kind; print -n pi > $r/agents/L.kind; touch $r/agents/{K,L}.start
print -r -- '2026-01-01T00:00:00Z K: do it' > $r/evidence/prompts.log
node --input-type=module -e '
  import { DatabaseSync } from "node:sqlite";
  const db = new DatabaseSync(process.argv[1]), dir = process.argv[2];
  db.exec("create table session_v2(id,parent_id,directory,time_created); create table session_message(session_id,type,seq,time_created,data); create table session_part(session_id,ordinal,time_created,data)");
  for (const [id, parent] of [["main", null], ["sub", "main"], ["other", null]]) db.prepare("insert into session_v2 values(?,?,?,1)").run(id, parent, dir);
  for (const [id, text] of [["main", "do it"], ["other", "not K"]]) db.prepare("insert into session_message values(?,?,1,1,?)").run(id, "user", JSON.stringify({ text }));
  const part = (id, code) => db.prepare("insert into session_part values(?,1,2,?)").run(id, JSON.stringify({ type: "tool", name: "execute", state: { input: { code } } }));
  part("sub", "const a=await tools[\"dibs\"].todo_status({id:\"x\", force: true}); return {a}");
  part("other", "await tools.dibs.todo_wait({ids:[]})");
' $d/oc.db $r/work
out=$(cd $r/work && OPENCODE_DB=$d/oc.db DIBS_E2E_ROOT=$d/e2e DIBS_DEV_DIR=$d DIBS_VERSION=local zsh $HERE/run-scenario.sh collect s1 2>&1); crc=$?
log=$r/evidence/K-tools.log
(( crc == 0 )) && [[ $out == *"FAIL: no pi log for L"* ]] && report "collect reports a missing Pi log and carries on" yes || report "collect reports a missing Pi log and carries on" no
grep -qF 'tool todo_status {"id":"x", "force":true}' $log && report "opencode log has the subagent's dibs call" yes || report "opencode log has the subagent's dibs call" no
grep -q todo_wait $log && report "opencode log leaves out other sessions" no || report "opencode log leaves out other sessions" yes
[[ $out == *"FAIL: no force usage"* ]] && report "force in opencode code is caught" yes || report "force in opencode code is caught" no

(( fails )) && { print "$fails case(s) failed"; exit 1; }
print "all cases passed"
exit 0
