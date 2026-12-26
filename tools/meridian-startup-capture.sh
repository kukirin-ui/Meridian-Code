#!/data/data/com.termux/files/usr/bin/bash
# Cold-start capture for all 5 Meridian apps.
# Force-stop → clear logcat → start each app → 30s observation with screenshots + metrics + logcat.
# Result: ~/storage/downloads/meridian-startup-capture-YYYYMMDD-HHMMSS.tar.gz

set -u
command -v adb >/dev/null 2>&1 || { echo "ERROR: adb nije pronađen."; exit 1; }
adb get-state >/dev/null 2>&1 || { echo "ERROR: ADB nije povezan."; exit 1; }

STAMP=$(date '+%Y%m%d-%H%M%S')
BASE="$HOME/storage/downloads"
OUTDIR="$BASE/meridian-startup-capture-$STAMP"
mkdir -p "$OUTDIR" || { echo "ERROR: ne mogu napraviti $OUTDIR"; exit 1; }

echo "MERIDIAN STARTUP CAPTURE"
echo "Output: $OUTDIR"
echo "Started: $(date -Iseconds)"
echo

declare -a APPS=(
  "Chat:com.meridian.chat"
  "Parallel:com.meridian.parallel"
  "NullCloud:com.meridian.nullcloud"
  "Gaming:com.meridian.shell.gaming"
  "Core:com.meridian.core"
)

echo "===== Force-stop svih Meridian paketa ====="
for entry in "${APPS[@]}"; do
  pkg="${entry#*:}"
  adb shell am force-stop "$pkg" 2>/dev/null || true
done
sleep 2

echo "===== Clear logcat ====="
adb logcat -c 2>/dev/null || true
sleep 1

{
  echo "MERIDIAN STARTUP CAPTURE"
  echo "Started: $(date -Iseconds)"
  echo
  echo "===== Device ====="
  adb shell getprop ro.product.model
  adb shell getprop ro.build.version.release
  adb shell getprop ro.build.version.sdk
  echo
  echo "===== WebView ====="
  adb shell dumpsys webviewupdate 2>/dev/null | head -40
} > "$OUTDIR/device-info.txt"

for entry in "${APPS[@]}"; do
  name="${entry%%:*}"
  pkg="${entry#*:}"
  APPDIR="$OUTDIR/$name"
  mkdir -p "$APPDIR"

  echo
  echo "===== $name ($pkg) ====="
  echo "Force-stop + start..."

  adb shell am force-stop "$pkg" 2>/dev/null || true
  sleep 1

  adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true
  START_TS=$(date +%s)

  for sec in 0 2 5 10 15 20 25 30; do
    now=$(date +%s)
    elapsed=$((now - START_TS))
    while [ $elapsed -lt $sec ]; do
      sleep 0.5
      now=$(date +%s)
      elapsed=$((now - START_TS))
    done

    echo "  sample ${sec}s"
    {
      echo "===== $name | elapsed=${sec}s | $(date -Iseconds) ====="
      echo "--- PID ---"
      adb shell pidof "$pkg" 2>/dev/null || echo "no-pid"
      echo
      echo "--- Activity (top) ---"
      adb shell dumpsys activity activities 2>/dev/null | grep -A2 -E "mResumedActivity|topResumedActivity|com.meridian" | head -30 || true
      echo
      echo "--- Meminfo ---"
      adb shell dumpsys meminfo "$pkg" 2>/dev/null | head -40 || true
      echo
      echo "--- Gfxinfo ---"
      adb shell dumpsys gfxinfo "$pkg" 2>/dev/null | head -30 || true
    } > "$APPDIR/sample-${sec}s.txt"

    adb exec-out screencap -p > "$APPDIR/screen-${sec}s.png" 2>/dev/null || true
  done

  {
    echo "===== Final metrics $name ====="
    adb shell dumpsys gfxinfo "$pkg" reset 2>/dev/null || true
    sleep 0.5
    adb shell dumpsys gfxinfo "$pkg" 2>/dev/null || true
    echo
    adb shell dumpsys meminfo "$pkg" 2>/dev/null || true
  } > "$APPDIR/final-metrics.txt"

  echo "  done $name"
  adb shell input keyevent KEYCODE_HOME 2>/dev/null || true
  sleep 2
done

echo
echo "===== Continuous logcat (filtered) ====="
adb logcat -d -v threadtime -s MeridianOrigin:I MeridianBoot:I MeridianBootWeb:I MeridianBootCore:I AndroidRuntime:E ActivityManager:I 2>&1 | \
  tee "$OUTDIR/logcat-filtered.txt" | tail -n 5 >/dev/null

echo
echo "===== Packaging ====="
cd "$BASE"
tar -czf "meridian-startup-capture-$STAMP.tar.gz" "meridian-startup-capture-$STAMP"
echo "Saved: $BASE/meridian-startup-capture-$STAMP.tar.gz"
echo "Pošalji taj tar.gz."
