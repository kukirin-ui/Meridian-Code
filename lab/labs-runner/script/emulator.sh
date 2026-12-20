#!/usr/bin/env bash
# Boot a virtual Android phone on a GitHub ubuntu runner (KVM) and test it the way Labs tests a phone: boot, services,
# HALs, SELinux, crashes, ANRs, packages, and a second boot. Writes $OUT/results.json (result.py beside it).
set -u
OUT="${OUT:-out}"; API="${API:-36}"; mkdir -p "$OUT"; H="$(cd "$(dirname "$0")" && pwd)"; R() { python3 "$H/result.py" "$@"; }
IMG="system-images;android-${API};google_apis;x86_64"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"; SM="$SDK/cmdline-tools/latest/bin/sdkmanager"; AM="$SDK/cmdline-tools/latest/bin/avdmanager"
export PATH="$SDK/platform-tools:$SDK/emulator:$PATH" ANDROID_SDK_ROOT="$SDK" ANDROID_HOME="$SDK" ANDROID_USER_HOME="$HOME/.android" ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"   # newer SDK tools keep AVDs under ~/.config/.android unless told: one place for both tools
# KVM for the runner user (the udev rule GitHub documents for hardware-accelerated Android)
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules >/dev/null
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm && sudo udevadm settle --timeout=20
[ -e /dev/kvm ] && [ ! -w /dev/kvm ] && sudo chmod 666 /dev/kvm   # the rule can lag behind the trigger
ls -l /dev/kvm 2>&1
if [ ! -w /dev/kvm ]; then R run.emu "Boot an Android image in the emulator" BLOCKED NONE "No usable /dev/kvm on this runner ($(ls -l /dev/kvm 2>&1))."; exit 0; fi
yes | "$SM" --licenses >/dev/null 2>&1
echo "installing $IMG" >&2
if ! timeout 900 "$SM" "platform-tools" "emulator" "$IMG" >"$OUT/sdk.log" 2>&1; then R run.emu "Boot an Android image in the emulator" BLOCKED NONE "The SDK could not install $IMG." "$OUT/sdk.log"; exit 0; fi
echo no | "$AM" create avd -n labs -k "$IMG" -p "$ANDROID_AVD_HOME/labs.avd" --force >>"$OUT/sdk.log" 2>&1 && [ -f "$ANDROID_AVD_HOME/labs.ini" ] || { tail -n 20 "$OUT/sdk.log" >&2; R run.emu "Boot an Android image in the emulator" BLOCKED NONE "The virtual phone (AVD) could not be created." "$OUT/sdk.log"; exit 0; }
echo "emulator $("$SDK/emulator/emulator" -version 2>/dev/null | head -n1); AVDs: $("$SDK/emulator/emulator" -list-avds 2>&1 | tr '\n' ' ')" >&2
boot() {
  emulator -avd labs -no-metrics -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -camera-back none -camera-front none -accel on >"$OUT/emulator-$1.log" 2>&1 &
  EMU=$!; echo "$EMU" >"$OUT/emu-$1.pid"; T0=$(date +%s); echo "boot $1: emulator started (pid $EMU)" >&2   # boot runs in $( ): the pid reaches the script through the file
  if ! timeout 300 adb wait-for-device; then
    if kill -0 $EMU 2>/dev/null; then echo "boot $1: no device after 5 minutes, the emulator still runs" >&2; else wait $EMU; echo "boot $1: the emulator exited with code $? before adb saw it" >&2; fi
    tail -n 40 "$OUT/emulator-$1.log" >&2; echo -1; return 1; fi
  echo "boot $1: adb sees the device after $(( $(date +%s) - T0 )) s" >&2
  for i in $(seq 1 150); do [ "$(timeout 20 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && { echo "boot $1: completed after $(( $(date +%s) - T0 )) s" >&2; echo $(( $(date +%s) - T0 )); return 0; }
    kill -0 $EMU 2>/dev/null || { echo "boot $1: the emulator exited" >&2; tail -n 40 "$OUT/emulator-$1.log" >&2; echo -1; return 1; }; sleep 5; done
  echo "boot $1: not completed in 12.5 minutes" >&2; tail -n 40 "$OUT/emulator-$1.log" >&2; echo -1; return 1
}
S1=$(boot 1)
if [ "$S1" -lt 0 ]; then
  if grep -qE "boot|Boot completed|adb" "$OUT/emulator-1.log" && [ "$(wc -l <"$OUT/emulator-1.log")" -gt 20 ]; then R run.emu "Boot an Android image in the emulator" FAIL EMULATOR "Android $API started but did not finish booting." "$OUT/emulator-1.log"
  else R run.emu "Boot an Android image in the emulator" BLOCKED NONE "The emulator did not start on the runner (see its log): an environment problem, not a test of Android." "$OUT/emulator-1.log"; fi; exit 0; fi
adb shell 'for p in ro.build.fingerprint ro.build.version.release ro.build.version.sdk ro.product.cpu.abi ro.treble.enabled ro.boot.verifiedbootstate; do echo "$p=$(getprop $p)"; done; uname -r' >"$OUT/identity.txt" 2>&1
R run.emu "Boot an Android image in the emulator" PASS EMULATOR "Android $API booted in ${S1} s (google_apis x86_64, KVM)." "$OUT/identity.txt"
adb shell service list >"$OUT/services.txt" 2>&1; N=$(grep -c '^[0-9]' "$OUT/services.txt")
[ "$N" -gt 50 ] && R emu.services "System services registered" PASS EMULATOR "$N services registered with servicemanager." "$OUT/services.txt" || R emu.services "System services registered" FAIL EMULATOR "Only $N services registered." "$OUT/services.txt"
adb shell getenforce >"$OUT/selinux.txt" 2>&1; adb logcat -d -b all 2>/dev/null | grep -F 'avc:  denied' | tail -n 300 >>"$OUT/selinux.txt"
D=$(grep -c 'avc:  denied' "$OUT/selinux.txt"); M=$(head -n1 "$OUT/selinux.txt" | tr -d '\r')
[ "$M" = "Enforcing" ] && [ "$D" -eq 0 ] && R emu.selinux "SELinux: Enforcing, no denials" PASS EMULATOR "Enforcing, 0 denials after boot." "$OUT/selinux.txt" || R emu.selinux "SELinux: Enforcing, no denials" FAIL EMULATOR "$M, $D denials after boot." "$OUT/selinux.txt"
adb logcat -d -b crash >"$OUT/crash.txt" 2>&1; C=$(grep -cE 'FATAL EXCEPTION|Fatal signal' "$OUT/crash.txt")
[ "$C" -eq 0 ] && R emu.crash "No crashes after boot" PASS EMULATOR "The crash buffer is empty." "$OUT/crash.txt" || R emu.crash "No crashes after boot" FAIL EMULATOR "$C crashes after boot." "$OUT/crash.txt"
adb logcat -d -b events 2>/dev/null | grep -F am_anr >"$OUT/anr.txt"; A=$(grep -c am_anr "$OUT/anr.txt")
[ "$A" -eq 0 ] && R emu.anr "No ANRs after boot" PASS EMULATOR "No am_anr events." "$OUT/anr.txt" || R emu.anr "No ANRs after boot" FAIL EMULATOR "$A ANRs after boot." "$OUT/anr.txt"
adb shell 'getprop | grep "^\[init\.svc\."' >"$OUT/init.txt" 2>&1; RS=$(grep -c '\[restarting\]' "$OUT/init.txt")
[ "$RS" -eq 0 ] && R emu.init "No init service restarting" PASS EMULATOR "$(wc -l <"$OUT/init.txt") services, none restarting." "$OUT/init.txt" || R emu.init "No init service restarting" FAIL EMULATOR "$RS services restarting." "$OUT/init.txt"
adb shell pm list packages >"$OUT/packages.txt" 2>&1; P=$(grep -c '^package:' "$OUT/packages.txt")
[ "$P" -gt 20 ] && R emu.packages "Package manager answers" PASS EMULATOR "$P packages installed." || R emu.packages "Package manager answers" FAIL EMULATOR "Only $P packages." "$OUT/packages.txt"
# an app start right after boot can lose to the launcher's own first start: up to three tries, 15 s apart
for t in 1 2 3; do timeout 60 adb shell am start -W -n com.android.settings/.Settings >"$OUT/launch.txt" 2>&1; grep -q 'Status: ok' "$OUT/launch.txt" && break; sleep 15; done
grep -q 'Status: ok' "$OUT/launch.txt" && R emu.launch "An app starts (Settings)" PASS EMULATOR "$(grep -E 'TotalTime' "$OUT/launch.txt" | tr -d '\r')" "$OUT/launch.txt" || R emu.launch "An app starts (Settings)" FAIL EMULATOR "Settings did not start." "$OUT/launch.txt"
# a second boot: the same image must come back
timeout 30 adb emu kill >/dev/null 2>&1; sleep 5; kill "$(cat "$OUT/emu-1.pid" 2>/dev/null)" 2>/dev/null; timeout 60 adb wait-for-disconnect 2>/dev/null; S2=$(boot 2)
[ "$S2" -ge 0 ] && R emu.reboot "Boots again" PASS EMULATOR "Second boot in ${S2} s." || R emu.reboot "Boots again" FAIL EMULATOR "The second boot did not finish." "$OUT/emulator-2.log"
timeout 30 adb emu kill >/dev/null 2>&1; exit 0
