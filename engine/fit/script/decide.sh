#!/data/data/com.termux/files/usr/bin/sh
# engine/fit: the Fit's decision, made on the phone at the moment a model starts (Fit.status in Java, the same rule).
# Usage: sh decide.sh <need MiB> <margin MiB> <cap MiB, 0 none> <free MiB>   Prints FIT, TIGHT, NOFIT or UNKNOWN.
# The budget is what is free now, or the owner's cap when that is lower. RAM Plus (swap) is never counted.
N="$1"; M="$2"; C="$3"; A="$4"
case "$N$M$C$A" in *[!0-9-]*|"") echo UNKNOWN; exit 0;; esac
[ "$N" -lt 0 ] || [ "$A" -lt 0 ] && { echo UNKNOWN; exit 0; }
[ "$M" -lt 0 ] && M=0
B="$A"; [ "$C" -gt 0 ] && [ "$C" -lt "$A" ] && B="$C"
if [ $((N + M)) -le "$B" ]; then echo FIT; elif [ "$N" -le "$B" ]; then echo TIGHT; else echo NOFIT; fi
