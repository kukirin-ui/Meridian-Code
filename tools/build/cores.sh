# Sourced by the phone's build and tests: demanding work runs on the four fastest cores, the rest of the phone keeps the
# others (the owner, 26 December). MERIDIAN_CORES=all keeps every core; MERIDIAN_CORES=4-7 picks others.
# A phone with fewer than six cores, or one that hides their clocks, keeps all of them.
fast_cores() {
  for c in "${CPUS:-/sys/devices/system/cpu}"/cpu[0-9]*; do echo "$(cat "$c/cpufreq/cpuinfo_max_freq" 2>/dev/null) ${c##*cpu}"; done \
    | awk 'NF==2' | sort -k1,1rn -k2,2rn | awk '{ if (NR<=4) l=l (l?",":"") $2 } END { if (NR>=6) print l }'
}
on_fast_cores() {
  F=${MERIDIAN_CORES:-$(fast_cores)}
  CORES_WORD="Cores: every one"
  [ "$F" != all ] || { echo "$CORES_WORD (MERIDIAN_CORES=all)"; return 0; }
  [ -n "$F" ] || { CORES_WORD="Cores: every one (this phone's core clocks could not be read)"; echo "$CORES_WORD"; return 0; }
  if command -v taskset >/dev/null 2>&1 && taskset -cp "$F" $$ >/dev/null 2>&1; then
    MERIDIAN_TEST_JOBS=${MERIDIAN_TEST_JOBS:-4}; export MERIDIAN_TEST_JOBS   # as many page tests at once as before
    CORES_WORD="Cores: $(sed -n 's/^Cpus_allowed_list:[[:space:]]*//p' /proc/$$/status) (MERIDIAN_CORES=all for every core)"   # read back, not assumed
  else CORES_WORD="Cores: every one (they could not be chosen: pkg install util-linux)"; fi
  echo "$CORES_WORD"
}
