#!/usr/bin/env zsh
# Self-check for the verdict and finish logic in run-all.sh. No Rex, no agents.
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

(( fails )) && { print "$fails case(s) failed"; exit 1; }
print "all cases passed"
exit 0
