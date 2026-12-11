/* Meridian Doctor: the family's diagnostic library and its diagnose-and-fix loop.
   One file, the same copy in Parallel, Chat and NullCloud (kit/doctor/meridian-doctor.js; tests/doctortest.js keeps them equal).

   ICM on every recipe:
     Intent   what the recipe is for, in one line
     Context  read-only checks first (they print KEY=value facts); nothing changes the phone
     Method   one fix at a time, the least disruptive first; the exact commands are shown and run only after Approve;
              then the same checks run again, so every fix is verified, and the next fix comes only if it is still broken
   A fix that failed is not offered again in the same session. Every outcome is logged as a learned card (problem, fix, result);
   a fix that worked three times and never failed for the same problem becomes proven and is offered first.

   Runs only through the app's own runners:
     core    Meridian Core's helper (ADB shell rights, no root): svc, cmd, settings, dumpsys, device_config, pm
     termux  Termux (the user's own shell)
     tlm     Core's reading of the phone (MeridianTelemetry: memory, temperatures, battery, storage); nothing is read twice
   Nothing here needs root.

   Chat and NullCloud: skill() is the model's instruction. The model answers with a JSON array of recipe ids; parsePlan() keeps
   only ids from this library. The plan goes to Parallel through Meridian Core (the cmd.parallel port); Parallel runs it
   here and sends the result back to the app and chat thread it came from. */
(function () {
  "use strict";
  if (window.MeridianDoctor) return;
  var VERSION = "2026-11-09";
  var MD = "/data/local/tmp/.meridian";
  var FAMILY_PKGS = "com.meridian.core com.meridian.chat com.meridian.parallel com.meridian.nullcloud com.meridian.shell.gaming";

  /* ------------------------------------------------------------------ areas and their read-only checks */
  var AREAS = [
    { id: "net", title: "Network", hint: "No internet, slow, DNS, Wi-Fi or mobile data", checks: ["net-state", "net-reach"] },
    { id: "storage", title: "Storage", hint: "No space left, downloads or installs fail", checks: ["storage-read", "storage-state"] },
    { id: "memory", title: "Memory", hint: "Killed, out of memory, the phone is slow", checks: ["memory-state", "termux-keep-state"] },
    { id: "heat", title: "Heat", hint: "The phone is hot or slows down under load", checks: ["heat-read", "heat-state"] },
    { id: "battery", title: "Battery", hint: "Low, draining fast, battery health", checks: ["battery-read", "battery-state"] },
    { id: "termux", title: "Termux", hint: "Termux stops, is killed or refuses commands", checks: ["termux-keep-state", "termux-state"] },
    { id: "packages", title: "Packages", hint: "pkg or apt fails, broken or half-installed packages", checks: ["packages-state"] },
    { id: "model", title: "Local model", hint: "llama-server does not answer or a model will not load", checks: ["model-state", "memory-state"] },
    { id: "core", title: "Meridian Core", hint: "Readings or tweaks say Core is not running", checks: ["core-state"] },
    { id: "permissions", title: "Permissions", hint: "Termux refuses Meridian apps (RUN_COMMAND)", checks: ["perm-state", "termux-state"] }
  ];

  var CHECKS = {
    "net-state": { via: "core", script: [
      'echo "AIRPLANE=$(settings get global airplane_mode_on)"',
      'echo "WIFI=$(settings get global wifi_on)"',
      'echo "DATA=$(settings get global mobile_data)"',
      's=$(cmd wifi status 2>/dev/null | grep -o \'connected to "[^"]*"\' | head -n 1 | cut -d\'"\' -f2); echo "SSID=$s"',
      'echo "PDNS=$(settings get global private_dns_mode)"',
      'echo "PDNS_HOST=$(settings get global private_dns_specifier)"',
      'echo "PROXY=$(settings get global http_proxy)"',
      'echo "VPN=$(dumpsys connectivity 2>/dev/null | grep -E "NetworkAgentInfo.*VPN" | grep -c CONNECTED)"'
    ].join("\n") },
    "net-reach": { via: "termux", script: [
      'p(){ ping -c 2 -W 2 "$1" >/dev/null 2>&1 && echo ok || echo fail; }',
      'echo "IP1=$(p 1.1.1.1)"',
      'echo "IP2=$(p 8.8.8.8)"',
      'o=$(ping -c 1 -W 2 example.com 2>&1); case "$o" in PING*) echo "DNS=ok";; *) echo "DNS=fail";; esac',
      'if command -v curl >/dev/null 2>&1; then echo "WEB=$(curl -s -m 8 -o /dev/null -w "%{http_code}" http://connectivitycheck.gstatic.com/generate_204 2>/dev/null)"; else echo "WEB=nocurl"; fi'
    ].join("\n") },
    "storage-read": { via: "tlm", read: function (d) { var k = d.disk || {}; return (k.dataFree != null ? "HOME_FREE_MB=" + Math.floor(k.dataFree / 1024) + "\n" : "") + (k.sharedFree != null ? "SHARED_FREE_MB=" + Math.floor(k.sharedFree / 1024) : ""); } },
    "storage-state": { via: "termux", script: [
      'echo "APT_CACHE_MB=$(du -sm "$PREFIX/var/cache/apt" 2>/dev/null | cut -f1)"',
      'echo "USER_CACHE_MB=$(du -sm "$HOME/.cache" "$HOME/.npm/_cacache" 2>/dev/null | awk \'{ s += $1 } END { print s + 0 }\')"'
    ].join("\n") },
    "memory-state": { via: "tlm", read: function (d) { return "MEM_TOTAL_MB=" + Math.floor((d.memTotal || 0) / 1024) + "\nMEM_AVAIL_MB=" + Math.floor((d.memAvail || 0) / 1024) + (d.swapFree != null ? "\nSWAP_FREE_MB=" + Math.floor(d.swapFree / 1024) : ""); } },
    "termux-keep-state": { via: "core", script: [
      'echo "PHANTOM=$(device_config get activity_manager max_phantom_processes 2>/dev/null)"',
      'echo "BUCKET=$(am get-standby-bucket com.termux 2>/dev/null)"',
      'echo "WHITELIST=$(dumpsys deviceidle whitelist 2>/dev/null | grep -c com.termux)"'
    ].join("\n") },
    "termux-state": { via: "termux", script: [
      '[ -d "$HOME/storage/shared" ] && echo "STORAGE_LINK=yes" || echo "STORAGE_LINK=no"',
      'grep -qE "^[[:space:]]*allow-external-apps[[:space:]]*=[[:space:]]*true" "$HOME/.termux/termux.properties" 2>/dev/null && echo "EXT_APPS=yes" || echo "EXT_APPS=no"',
      'echo "DPKG_BROKEN=$(dpkg --audit 2>/dev/null | grep -c .)"'
    ].join("\n") },
    "heat-read": { via: "tlm", read: function (d) { return (d.battery != null ? "BATT_TEMP_C=" + Math.floor(d.battery) + "\n" : "") + (d.status != null ? "THERMAL=" + d.status : ""); } },
    "heat-state": { via: "core", script: 'echo "PROFILE=$(cat ' + MD + '/profile 2>/dev/null || echo normal)"' },
    "battery-read": { via: "tlm", read: function (d) { var b = d.batt || {}; return ["level", "status", "health"].filter(function (k) { return b[k] != null; }).map(function (k) { return k.toUpperCase() + "=" + b[k]; }).join("\n") + (d.battery != null ? "\nBATT_TEMP_C=" + Math.floor(d.battery) : ""); } },
    "battery-state": { via: "core", script: 'echo "SAVER=$(settings get global low_power)"' },
    "packages-state": { via: "termux", script: [
      'echo "DPKG_BROKEN=$(dpkg --audit 2>/dev/null | grep -c .)"',
      'apt-get check >/dev/null 2>&1 && echo "APT=ok" || echo "APT=broken"',
      'n=0; for x in /proc/[0-9]*/comm; do case "$(cat "$x" 2>/dev/null)" in apt|apt-get|dpkg) n=$((n+1));; esac; done; echo "APT_RUNNING=$n"'
    ].join("\n") },
    "model-state": { via: "termux", script: [
      'command -v llama-server >/dev/null 2>&1 && echo "LLAMA=yes" || echo "LLAMA=no"',
      'if command -v curl >/dev/null 2>&1 && curl -s -m 3 http://127.0.0.1:8080/health >/dev/null 2>&1; then echo "SERVER=ok"; else echo "SERVER=off"; fi',
      'echo "MODELS=$(ls "$HOME"/models/*.gguf "$HOME"/models/*/*.gguf /storage/emulated/0/modelsAndroid/*.gguf 2>/dev/null | grep -vc mmproj)"'
    ].join("\n") },
    "core-state": { via: "core", script: 'echo "CORE=ok"' },
    "perm-state": { via: "core", script: [
      'm=""; for p in com.meridian.chat com.meridian.parallel com.meridian.nullcloud com.meridian.shell.gaming; do pm path $p >/dev/null 2>&1 || continue;',
      '  dumpsys package $p 2>/dev/null | grep -q "com.termux.permission.RUN_COMMAND: granted=true" || m="$m $p"; done',
      'echo "RUN_COMMAND_MISSING=$m"'
    ].join("\n") }
  };

  /* ------------------------------------------------------------------ recipes (one step each; kind: check = read-only, fix = changes something) */
  function saveOrig(key, read) { return 'mkdir -p ' + MD + '; [ -f ' + MD + '/' + key + '-orig ] || echo "' + read + '" > ' + MD + '/' + key + '-orig\n'; }
  var R = [
    /* network: the six from the network skill, then the wider ladder */
    { id: "net-toggle-wifi", area: "net", kind: "fix", via: "core", risk: "low", title: "Turn Wi-Fi off and on",
      intent: "Reconnect Wi-Fi from scratch; clears a stuck connection or address.",
      script: 'svc wifi disable\nsleep 2\nsvc wifi enable\nsleep 8\necho "WIFI=$(settings get global wifi_on)"' },
    { id: "net-toggle-data", area: "net", kind: "fix", via: "core", risk: "low", title: "Turn mobile data off and on",
      intent: "Reconnect mobile data; clears a stuck mobile session.",
      script: 'svc data disable\nsleep 2\nsvc data enable\nsleep 6\necho "DATA=$(settings get global mobile_data)"' },
    { id: "net-forget-current", area: "net", kind: "fix", via: "core", risk: "high", destructive: true, title: "Forget the current Wi-Fi network",
      intent: "Drop a saved network whose settings are broken. You need its password to join again.",
      script: 's=$(cmd wifi status 2>/dev/null | grep -o \'connected to "[^"]*"\' | head -n 1 | cut -d\'"\' -f2)\n'
        + '[ -n "$s" ] || { echo "No Wi-Fi network is connected."; exit 1; }\n'
        + 'id=$(cmd wifi list-networks 2>/dev/null | awk -v s="$s" \'NR > 1 && index($0, s) { print $1; exit }\')\n'
        + '[ -n "$id" ] || { echo "The saved network $s was not found."; exit 1; }\n'
        + 'cmd wifi forget-network "$id"\necho "Forgot $s (network $id). Join it again in Settings with its password."' },
    { id: "net-check-dns", area: "net", kind: "check", via: "termux", risk: "read", title: "Check DNS and reachability",
      intent: "Ping two public DNS servers and a public name.", script: CHECKS["net-reach"].script },
    { id: "net-speedtest", area: "net", kind: "check", via: "termux", risk: "read", title: "Speed test (Cloudflare)",
      intent: "Download 10 MB from Cloudflare and report the speed.",
      script: 'command -v curl >/dev/null 2>&1 || { echo "curl is missing: pkg install curl"; exit 1; }\n'
        + 's=$(curl -o /dev/null -s -m 40 -w "%{speed_download}" "https://speed.cloudflare.com/__down?bytes=10000000")\n'
        + 'echo "SPEED_MBIT=$(awk -v s="${s:-0}" \'BEGIN { printf "%.1f", s * 8 / 1000000 }\')"' },
    { id: "net-full-reset", area: "net", kind: "plan", risk: "low", title: "Full network reset",
      intent: "Wi-Fi and mobile data off and on, then check again.", steps: ["net-toggle-wifi", "net-toggle-data", "net-check-dns", "net-speedtest"] },
    { id: "net-status", area: "net", kind: "check", via: "core", risk: "read", title: "Network status",
      intent: "Read Wi-Fi, mobile data, airplane mode, Private DNS, proxy and VPN.", script: CHECKS["net-state"].script },
    { id: "net-wifi-on", area: "net", kind: "fix", via: "core", risk: "low", title: "Turn Wi-Fi on",
      intent: "Wi-Fi and mobile data were both off.", script: 'svc wifi enable\nsleep 8\necho "WIFI=$(settings get global wifi_on)"' },
    { id: "net-data-on", area: "net", kind: "fix", via: "core", risk: "low", title: "Turn mobile data on",
      intent: "Mobile data was off.", script: 'svc data enable\nsleep 6\necho "DATA=$(settings get global mobile_data)"' },
    { id: "net-airplane-off", area: "net", kind: "fix", via: "core", risk: "low", title: "Turn airplane mode off",
      intent: "Airplane mode blocks every connection.", script: 'cmd connectivity airplane-mode disable\nsleep 8\necho "AIRPLANE=$(settings get global airplane_mode_on)"' },
    { id: "net-airplane-cycle", area: "net", kind: "fix", via: "core", risk: "medium", title: "Airplane mode on and off",
      intent: "Restart every radio at once; for a connection that stays dead after Wi-Fi and data were restarted.",
      script: 'cmd connectivity airplane-mode enable\nsleep 4\ncmd connectivity airplane-mode disable\nsleep 10\necho "AIRPLANE=$(settings get global airplane_mode_on)"' },
    { id: "net-pdns-auto", area: "net", kind: "fix", via: "core", risk: "low", title: "Private DNS to Automatic",
      intent: "A Private DNS host that does not answer breaks every name. Automatic uses the network's DNS. The old setting is kept.",
      script: saveOrig("pdns", "$(settings get global private_dns_mode) $(settings get global private_dns_specifier)")
        + 'settings put global private_dns_mode opportunistic\nsleep 3\necho "PDNS=$(settings get global private_dns_mode)"' },
    { id: "net-pdns-restore", area: "net", kind: "fix", via: "core", risk: "low", title: "Restore the old Private DNS",
      intent: "Put back the Private DNS setting saved before it was changed.",
      script: 'f=' + MD + '/pdns-orig; [ -f $f ] || { echo "Nothing saved."; exit 1; }\nread m h < $f\nsettings put global private_dns_mode "$m"\n[ -n "$h" ] && [ "$h" != null ] && settings put global private_dns_specifier "$h"\nrm -f $f\necho "PDNS=$(settings get global private_dns_mode)"' },
    { id: "net-proxy-clear", area: "net", kind: "fix", via: "core", risk: "medium", title: "Remove the proxy",
      intent: "A global proxy that does not answer blocks the web. The old value is kept.",
      script: saveOrig("proxy", "$(settings get global http_proxy)") + 'settings put global http_proxy :0\nsleep 2\necho "PROXY=$(settings get global http_proxy)"' },
    { id: "net-portal", area: "net", kind: "fix", via: "core", risk: "low", title: "Open the sign-in page",
      intent: "The network wants a sign-in (hotel, train, café). This opens a plain page so the sign-in shows.",
      script: 'am start -a android.intent.action.VIEW -d http://neverssl.com >/dev/null 2>&1\necho "Opened. Sign in there, then check again."' },
    /* storage */
    { id: "storage-apt-clean", area: "storage", kind: "fix", via: "termux", risk: "low", title: "Delete downloaded installer files",
      intent: "pkg keeps every downloaded .deb; installed tools stay.", script: 'apt-get clean\napt-get autoclean -y >/dev/null 2>&1\ndf -h "$HOME" | tail -n 1' },
    { id: "storage-cache-clean", area: "storage", kind: "fix", via: "termux", risk: "medium", title: "Delete pip and npm caches",
      intent: "Download caches only; projects, models and installed packages stay.",
      script: 'rm -rf "$HOME/.cache/pip" "$HOME/.npm/_cacache"\ndf -h "$HOME" | tail -n 1' },
    { id: "storage-biggest", area: "storage", kind: "check", via: "termux", risk: "read", title: "List the biggest files and folders",
      intent: "Show what fills the Termux home, biggest first. Nothing is deleted.", script: 'du -ah "$HOME" 2>/dev/null | sort -rh | head -n 20' },
    /* memory */
    { id: "mem-free", area: "memory", kind: "fix", via: "core", risk: "low", title: "Release RAM",
      intent: "Stop background apps, never the Meridian apps, Termux or the keyboard (the same as Release RAM in Gaming and Chat).",
      /* the family's one way to stop apps (hardware/task-killer, meridian-stop-apps.js); the checks after it read Core's memory */
      script: MeridianPage.need("taskkiller.stopApps") ? MeridianPage.need("taskkiller.stopApps").script({ how: "kill", running: false }) : 'echo "Release RAM is not part of this page"; exit 1' },
    /* Termux kept alive */
    { id: "termux-phantom-off", area: "termux", kind: "fix", via: "core", risk: "medium", title: "Stop Android killing Termux's processes",
      intent: "Android 12+ kills child processes over 32 (the phantom process killer); long builds and servers die with signal 9.",
      script: 'device_config set_sync_disabled_for_tests persistent\ndevice_config put activity_manager max_phantom_processes 2147483647\nsettings put global settings_enable_monitor_phantom_procs false\necho "PHANTOM=$(device_config get activity_manager max_phantom_processes)"' },
    { id: "termux-keep-on", area: "termux", kind: "fix", via: "core", risk: "low", title: "Keep Termux alive",
      intent: "No battery optimization, background run allowed, active standby bucket (the same as Keep Termux alive in Parallel).",
      script: 'dumpsys deviceidle whitelist +com.termux >/dev/null 2>&1\nfor op in RUN_IN_BACKGROUND RUN_ANY_IN_BACKGROUND WAKE_LOCK; do cmd appops set com.termux $op allow; done\nam set-standby-bucket com.termux active\ncmd activity set-inactive com.termux false\necho "BUCKET=$(am get-standby-bucket com.termux)"' },
    { id: "termux-external-apps", area: "permissions", kind: "fix", via: "termux", risk: "low", title: "Let Meridian apps run commands in Termux",
      intent: "Termux refuses other apps unless allow-external-apps = true in ~/.termux/termux.properties.",
      script: 'mkdir -p "$HOME/.termux"; f="$HOME/.termux/termux.properties"; touch "$f"\n'
        + 'if grep -qE "^[[:space:]]*#?[[:space:]]*allow-external-apps" "$f"; then sed -i -E "s/^[[:space:]]*#?[[:space:]]*allow-external-apps.*/allow-external-apps = true/" "$f"; else echo "allow-external-apps = true" >> "$f"; fi\n'
        + 'termux-reload-settings 2>/dev/null\ngrep allow-external-apps "$f"' },
    { id: "termux-storage", area: "termux", kind: "fix", via: "termux", risk: "low", title: "Link shared storage into Termux",
      intent: "Creates ~/storage. Android asks once for Files permission.",
      script: 'termux-setup-storage\nsleep 6\n[ -d "$HOME/storage/shared" ] && echo "STORAGE_LINK=yes" || echo "STORAGE_LINK=no"' },
    /* packages */
    { id: "pkg-heal", area: "packages", kind: "fix", via: "termux", risk: "medium", title: "Finish half-installed packages",
      intent: "An install that stopped halfway leaves dpkg broken; this finishes it and fixes dependencies.",
      script: 'dpkg --configure -a\napt-get -f install -y\necho "DPKG_BROKEN=$(dpkg --audit 2>/dev/null | grep -c .)"' },
    { id: "pkg-update", area: "packages", kind: "fix", via: "termux", risk: "low", title: "Refresh the package catalog",
      intent: "An old catalog points to files that no longer exist.", script: 'pkg update -y 2>&1 | tail -n 5' },
    /* heat and battery: the same Android and Samsung settings as Gaming's clock profiles (no root) */
    { id: "heat-cool", area: "heat", kind: "fix", via: "core", risk: "medium", title: "Cool profile",
      intent: "Ask Android and Samsung to hold the clocks lower until the phone cools (Gaming's Cool profile). Undo: Normal profile.",
      script: 'mkdir -p ' + MD + '\ncmd power set-fixed-performance-mode-enabled false\nsettings put global sem_enhanced_cpu_responsiveness 0\nsettings put global sem_power_mode_limited_cpu_enabled 1\nsettings put global restricted_device_performance 1,1\nsettings put global low_power 1\ncmd thermalservice override-status 3\necho cool > ' + MD + '/profile\necho "PROFILE=cool"' },
    { id: "heat-normal", area: "heat", kind: "fix", via: "core", risk: "low", title: "Normal profile",
      intent: "Give the clocks back to Android and Samsung (Gaming's Normal profile).",
      script: 'mkdir -p ' + MD + '\ncmd thermalservice reset\ncmd power set-fixed-performance-mode-enabled false\nsettings put global sem_enhanced_cpu_responsiveness 0\nsettings put global sem_power_mode_limited_cpu_enabled 0\nsettings put global restricted_device_performance 0,0\nsettings put global low_power 0\nsettings put secure game_auto_temperature_control 1\necho normal > ' + MD + '/profile\necho "PROFILE=normal"' },
    { id: "battery-saver-on", area: "battery", kind: "fix", via: "core", risk: "low", title: "Battery saver on",
      intent: "The battery is low and battery saver is off.", script: 'settings put global low_power 1\necho "SAVER=$(settings get global low_power)"' },
    /* local model */
    { id: "model-install-llama", area: "model", kind: "fix", via: "termux", risk: "low", title: "Install llama.cpp",
      intent: "llama-server is not installed in Termux.", script: 'pkg install -y llama-cpp\ncommand -v llama-server' },
    /* permissions and Core */
    { id: "perm-run-command", area: "permissions", kind: "fix", via: "core", risk: "low", title: "Grant Termux RUN_COMMAND to the Meridian apps",
      intent: "Without it Termux refuses every command a Meridian app sends.",
      script: 'for p in com.meridian.chat com.meridian.parallel com.meridian.nullcloud com.meridian.shell.gaming; do pm path $p >/dev/null 2>&1 && pm grant $p com.termux.permission.RUN_COMMAND 2>/dev/null && echo "granted $p"; done; true' },
    { id: "core-open", area: "core", kind: "open", pkg: "com.meridian.core", risk: "read", title: "Open Meridian Core",
      intent: "Core's helper runs every no-root fix. Open Core and tap Connect (Wireless debugging must be on)." }
  ];
  var BY = {}; R.forEach(function (r) { BY[r.id] = r; });

  /* ------------------------------------------------------------------ rules: facts -> findings, the fix ladder, and done */
  function num(v) { var s = String(v == null ? "" : v).trim(); if (!s) return NaN; var n = Number(s); return isFinite(n) ? n : NaN; }
  function on(v) { var s = String(v == null ? "" : v).trim(); return s !== "" && s !== "0" && s !== "null" && s !== "undefined"; }
  var RULES = {
    net: function (f) {
      var out = { findings: [], ladder: [], ok: f.WEB === "204" };
      var ip = f.IP1 === "ok" || f.IP2 === "ok";
      if (f.WEB === "nocurl") out.findings.push("curl is not installed in Termux, so the web check could not run.");
      if (f.CORE === "off") out.findings.push("Meridian Core is not running: Wi-Fi, data and DNS settings cannot be read or changed. Open Core and tap Connect.");
      if (out.ok) { out.findings.push("The connection works: the internet, DNS and the web answer."); return out; }
      if (f.AIRPLANE === "1") { out.findings.push("Airplane mode is on."); out.ladder.push("net-airplane-off"); }
      if (f.WIFI === "0" && f.DATA === "0") { out.findings.push("Wi-Fi and mobile data are both off."); out.ladder.push("net-wifi-on", "net-data-on"); }
      if (f.PROXY && ["null", ":0", ""].indexOf(String(f.PROXY).trim()) < 0) { out.findings.push("A global proxy is set: " + f.PROXY + "."); out.ladder.push("net-proxy-clear"); }
      if (/^\d{3}$/.test(f.WEB || "") && f.WEB !== "204" && f.WEB !== "000") { out.findings.push("The web answers with a page of its own (" + f.WEB + "): the network wants a sign-in."); out.ladder.push("net-portal"); }
      if (ip && f.DNS === "fail") {
        out.findings.push("The internet answers but names do not resolve: DNS is broken.");
        if (f.PDNS === "hostname") { out.findings.push("Private DNS is set to " + (f.PDNS_HOST || "a custom host") + "."); out.ladder.push("net-pdns-auto"); }
        if (on(f.WIFI)) out.ladder.push("net-toggle-wifi");
        if (f.DATA === "1") out.ladder.push("net-toggle-data");
      }
      if (!ip && f.DNS !== "ok") {
        out.findings.push("No route to the internet: 1.1.1.1 and 8.8.8.8 do not answer.");
        if (on(f.WIFI)) out.ladder.push("net-toggle-wifi");
        if (f.DATA === "1") out.ladder.push("net-toggle-data");
        out.ladder.push("net-airplane-cycle");
        if (f.SSID) out.ladder.push("net-forget-current");
      }
      if (num(f.VPN) > 0) out.findings.push("A VPN is connected; every connection goes through it. If the steps do not help, switch the VPN off and check again.");
      if (!out.ladder.length && ip && f.DNS === "ok") { out.findings.push("The internet and DNS answer but the web check failed; the network may block it."); out.ladder.push("net-toggle-wifi", "net-airplane-cycle"); }
      return out;
    },
    storage: function (f) {
      var free = num(f.HOME_FREE_MB), out = { findings: [], ladder: [], ok: free >= 1024 };
      if (!isFinite(free)) { out.findings.push("Free space could not be read."); return out; }
      out.findings.push(free + " MB free in the Termux home" + (isFinite(num(f.SHARED_FREE_MB)) ? ", " + f.SHARED_FREE_MB + " MB in shared storage" : "") + ".");
      if (out.ok) return out;
      if (num(f.APT_CACHE_MB) > 0) { out.findings.push("Downloaded installer files: " + f.APT_CACHE_MB + " MB."); out.ladder.push("storage-apt-clean"); }
      if (num(f.USER_CACHE_MB) > 0) { out.findings.push("pip and npm caches: " + f.USER_CACHE_MB + " MB."); out.ladder.push("storage-cache-clean"); }
      out.ladder.push("storage-biggest");
      return out;
    },
    memory: function (f) {
      var a = num(f.MEM_AVAIL_MB), tot = num(f.MEM_TOTAL_MB), out = { findings: [], ladder: [], ok: a >= 1024 && (!(tot > 0) || a / tot >= 0.12) };
      if (isFinite(a)) out.findings.push(a + " MB of " + (isFinite(tot) ? tot : "?") + " MB free" + (isFinite(num(f.SWAP_FREE_MB)) ? ", swap free " + f.SWAP_FREE_MB + " MB" : "") + ".");
      if (!out.ok) out.ladder.push("mem-free");
      if (f.PHANTOM && num(f.PHANTOM) < 1000) { out.findings.push("Android kills Termux's extra processes (limit " + f.PHANTOM + "): a big job can end with Killed."); out.ladder.push("termux-phantom-off"); out.ok = false; }
      return out;
    },
    heat: function (f) {
      var t = num(f.BATT_TEMP_C), s = num(f.THERMAL), out = { findings: [], ladder: [], ok: !(t >= 42) && !(s >= 2) };
      if (isFinite(t)) out.findings.push("Battery " + t + " °C" + (isFinite(s) ? ", thermal status " + s + " (0 = none, 1 = light, 2 = moderate, 3 = severe)" : "") + ", profile " + (f.PROFILE || "normal") + ".");
      if (!out.ok) out.ladder.push("mem-free", "heat-cool");
      else if (f.PROFILE === "cool" && t < 38) { out.findings.push("The phone is cool again; the Cool profile is still on."); out.ladder.push("heat-normal"); }
      return out;
    },
    battery: function (f) {
      var l = num(f.LEVEL), out = { findings: [], ladder: [], ok: true };
      if (isFinite(l)) out.findings.push("Battery " + l + " %, " + (f.STATUS === "2" ? "charging" : "not charging") + (isFinite(num(f.BATT_TEMP_C)) ? ", " + f.BATT_TEMP_C + " °C" : "") + ", saver " + (f.SAVER === "1" ? "on" : "off") + ".");
      if (f.HEALTH && f.HEALTH !== "2") { out.findings.push("Android reports battery health " + f.HEALTH + " (2 = good). A service centre can test it; no setting fixes it."); out.ok = false; }
      if (l <= 15 && f.SAVER !== "1" && f.STATUS !== "2") { out.ladder.push("battery-saver-on"); out.ok = false; }
      return out;
    },
    termux: function (f) {
      var out = { findings: [], ladder: [], ok: true };
      if (f.PHANTOM && num(f.PHANTOM) < 1000) { out.findings.push("Android kills Termux's extra processes (phantom process limit " + f.PHANTOM + ")."); out.ladder.push("termux-phantom-off"); out.ok = false; }
      if (f.WHITELIST === "0" || (f.BUCKET && ["10", "active"].indexOf(String(f.BUCKET).trim()) < 0)) { out.findings.push("Termux is battery-optimized (standby bucket " + (f.BUCKET || "?") + "), so Android may stop it."); out.ladder.push("termux-keep-on"); out.ok = false; }
      if (f.EXT_APPS === "no") { out.findings.push("allow-external-apps is not on: Termux may refuse Meridian apps."); out.ladder.push("termux-external-apps"); out.ok = false; }
      if (num(f.DPKG_BROKEN) > 0) { out.findings.push("Some packages are half-installed."); out.ladder.push("pkg-heal"); out.ok = false; }
      if (f.STORAGE_LINK === "no") { out.findings.push("Shared storage is not linked (~/storage)."); out.ladder.push("termux-storage"); }
      if (out.ok) out.findings.push("Termux is kept alive and set up for the Meridian apps.");
      return out;
    },
    packages: function (f) {
      var out = { findings: [], ladder: [], ok: !(num(f.DPKG_BROKEN) > 0) && f.APT !== "broken" };
      if (num(f.APT_RUNNING) > 0) out.findings.push("An apt or dpkg process is still running; wait for it or stop it in the Console.");
      if (!out.ok) { out.findings.push("The package database is broken or half-installed."); out.ladder.push("pkg-heal", "pkg-update"); }
      else out.findings.push("The package database is healthy.");
      return out;
    },
    model: function (f) {
      var out = { findings: [], ladder: [], ok: f.SERVER === "ok" };
      if (f.LLAMA === "no") { out.findings.push("llama.cpp is not installed in Termux."); out.ladder.push("model-install-llama"); }
      if (f.MODELS === "0") out.findings.push("No .gguf model in ~/models or /sdcard/modelsAndroid. Download one first.");
      if (f.SERVER === "off") out.findings.push("Nothing answers at 127.0.0.1:8080. Start the model in Chat > Local models.");
      else out.findings.push("llama-server answers at 127.0.0.1:8080.");
      var a = num(f.MEM_AVAIL_MB);
      if (isFinite(a) && a < 1500) { out.findings.push("Only " + a + " MB RAM free; a model may not load."); out.ladder.push("mem-free"); }
      return out;
    },
    core: function (f) {
      var out = { findings: [], ladder: [], ok: f.CORE === "ok" };
      out.findings.push(out.ok ? "Meridian Core's helper answers." : "Meridian Core's helper does not answer.");
      if (!out.ok) out.ladder.push("core-open");
      return out;
    },
    permissions: function (f) {
      var miss = String(f.RUN_COMMAND_MISSING || "").trim(), out = { findings: [], ladder: [], ok: !miss && f.EXT_APPS !== "no" };
      if (miss) { out.findings.push("Termux RUN_COMMAND is not granted to: " + miss + "."); out.ladder.push("perm-run-command"); }
      if (f.EXT_APPS === "no") { out.findings.push("allow-external-apps is not on in Termux."); out.ladder.push("termux-external-apps"); }
      if (out.ok) out.findings.push("Termux accepts commands from the Meridian apps.");
      return out;
    }
  };

  /* ------------------------------------------------------------------ the learned log (ICM learned cards, shared through Core) */
  var LOG_KEY = "m-doctor-learned", failedNow = {};
  function logGet() {
    var l = null;
    try { var e = window.MeridianBus && MeridianBus.read("prm.doctor"); l = e ? e.data : null; } catch (e) { l = null; }   /* the prm.doctor port */
    if (!l) try { l = JSON.parse(localStorage.getItem(LOG_KEY) || "null"); } catch (e) { l = null; }
    return l && typeof l === "object" ? l : {};
  }
  function logPut(l) {
    var s = JSON.stringify(l);
    try { localStorage.setItem(LOG_KEY, s); } catch (e) {}
    /* fixes run in Parallel, so Parallel owns the prm.doctor port; Chat and NullCloud read it */
    try { if (window.MeridianBus && MeridianBus.me() === "parallel") MeridianBus.publish("prm.doctor", l); } catch (e) {}
  }
  function problemKey(area, findings) { return area + ":" + (findings || []).map(function (x) { return String(x).replace(/[\d.]+/g, "#").slice(0, 60); }).join("|"); }
  function record(area, findings, fixId, worked) {
    var l = logGet(), k = problemKey(area, findings), c = l[k] || { area: area, problem: (findings || []).join(" "), fixes: {} };
    var x = c.fixes[fixId] || { ok: 0, fail: 0 };
    if (worked) x.ok++; else { x.fail++; failedNow[fixId] = 1; }
    x.last = Date.now(); c.fixes[fixId] = x;
    c.status = Object.keys(c.fixes).some(function (id) { return c.fixes[id].ok >= 3 && !c.fixes[id].fail; }) ? "proven" : "learned";
    l[k] = c; logPut(l);
    /* a fix that worked teaches the models too: an ICM learned card (Intent, Context, Method), improved instead of duplicated */
    if (worked && window.MeridianLearn && BY[fixId]) {
      var r = BY[fixId];
      try { MeridianLearn.save({ title: "Phone fix: " + r.title, intent: (findings || []).join(" ").slice(0, 600) || r.intent, context: "Meridian Doctor, area " + area + ". Checked on this phone before and after.",
        method: "Meridian Doctor recipe " + r.id + " (" + (r.via === "core" ? "through Meridian Core, no root" : "in Termux") + "):\n" + (r.script || r.title), sources: ["meridian-doctor:" + r.id],
        category: "phone-fixes", grade: x.ok >= 3 && !x.fail ? "proven on this phone" : "worked on this phone", from: "doctor", keys: [area, r.id] }); } catch (e) {}
    }
  }
  /* proven and learned fixes for the same problem first, failed-this-session fixes out */
  function order(area, findings, ladder) {
    var c = logGet()[problemKey(area, findings)], seen = {};
    var score = function (id) { var x = c && c.fixes[id]; if (!x) return 0; return x.fail ? -x.fail : (x.ok >= 3 ? 2 : 1); };
    return ladder.filter(function (id) { if (seen[id] || failedNow[id] || !BY[id]) return false; seen[id] = 1; return true; })
      .map(function (id, i) { return [id, i]; }).sort(function (a, b) { return (score(b[0]) - score(a[0])) || (a[1] - b[1]); }).map(function (x) { return x[0]; });
  }

  /* ------------------------------------------------------------------ running */
  function facts(out) { var f = {}; String(out || "").replace(/^([A-Z][A-Z0-9_]*)=(.*)$/gm, function (_, k, v) { f[k] = v.trim(); return ""; }); return f; }
  function exitCode(out) { var m = String(out || "").match(/\nexit (-?\d+)\s*$/); return m ? Number(m[1]) : 0; }
  function body(out) { return String(out || "").replace(/\n?exit -?\d+\s*$/, "").trim(); }
  /* run: { core(script, cb(out|null)), termux(script, cb(out|null)), open(pkg) } */
  function runStep(run, via, script, cb) {
    if (via === "tlm") {
      var T = window.MeridianTelemetry; if (!T || typeof script !== "function") { cb(null); return; }
      var d = T.fresh(); if (d) { cb(String(script(d) || "")); return; }
      T.next(function (n) { cb(n ? String(script(n) || "") : null); }); return;
    }
    var r = run && run[via];
    if (typeof r !== "function") { cb(null); return; }
    try { r(script, function (o) { cb(o == null ? null : String(o)); }); } catch (e) { cb(null); }
  }
  function diagnose(area, run, done) {
    var a = AREAS.filter(function (x) { return x.id === area; })[0];
    if (!a) { done({ area: area, findings: ["Unknown area " + area + "."], ladder: [], ok: false, facts: {} }); return; }
    var all = {}, list = a.checks.slice(), raw = [];
    (function next() {
      var id = list.shift();
      if (!id) {
        var res = RULES[area](all);
        res.area = area; res.facts = all; res.raw = raw.join("\n"); res.ladder = order(area, res.findings, res.ladder);
        /* a fix that needs Core while Core is down: open Core first */
        if (all.CORE === "off" && res.ladder.some(function (id) { return BY[id].via === "core"; })) res.ladder.unshift("core-open");
        done(res); return;
      }
      var c = CHECKS[id];
      runStep(run, c.via, c.via === "tlm" ? c.read : c.script, function (o) {
        if (o == null) { if (c.via === "core" || c.via === "tlm") all.CORE = "off"; else all.TERMUX = "off"; raw.push("[" + id + "] not available through " + c.via); }
        else { var f = facts(o); Object.keys(f).forEach(function (k) { all[k] = f[k]; }); raw.push("[" + id + "]\n" + body(o)); if (id === "core-state") all.CORE = f.CORE || "off"; }
        next();
      });
    })();
  }
  function runRecipe(id, run, cb) {
    var r = BY[id];
    if (!r) { cb({ ok: false, out: "Unknown recipe " + id }); return; }
    if (r.kind === "open") { try { run.open(r.pkg); cb({ ok: true, out: "Opened " + r.title.replace(/^Open /, "") + "." }); } catch (e) { cb({ ok: false, out: "Could not open it." }); } return; }
    runStep(run, r.via, r.script, function (o) {
      if (o == null) { cb({ ok: false, unavailable: true, out: r.via === "core" ? "Meridian Core is not running, so this step could not run. Open Core and tap Connect." : "Termux did not answer." }); return; }
      cb({ ok: exitCode(o) === 0, out: body(o), facts: facts(o) });
    });
  }

  /* ------------------------------------------------------------------ Chat and NullCloud: the skill, plan parsing, problem detection */
  function skill() {
    var lines = R.filter(function (r) { return r.kind !== "open"; }).map(function (r) { return "- " + r.id + ": " + r.title + (r.kind === "check" ? " (read-only)" : r.destructive ? " (destructive)" : "") + "."; });
    return "Meridian Doctor (Parallel runs these on the phone; Core's helper or Termux, no root).\n"
      + "When the user describes a phone, network, Termux, storage, memory, heat, battery, package or local-model problem:\n"
      + "1. Give a short diagnosis in one or two sentences.\n"
      + "2. Then a JSON array of recipe ids, least disruptive first, checks before fixes, in a ```json block.\n"
      + "3. Then one sentence on why. Use only these ids; never invent commands. If the problem is unclear, ask one question or start with the read-only checks.\n"
      + "Parallel shows every step and runs it only after the user approves; it checks again after each fix.\n"
      + "Recipes:\n" + lines.join("\n");
  }
  var PROBLEM = /\b(wi-?fi|wlan|internet|network|dns|offline|no connection|mobile data|hotspot|vpn|proxy|slow (?:speed|download|internet)|no space|storage full|disk full|out of memory|\bkilled\b|ram|overheat|too hot|heat|battery|drain|termux (?:stops|closes|killed|crash)|phantom|pkg|apt|dpkg|llama[- ]?server|model (?:will not|won't|does not) load|run_command|permission denied)\b|mre[žz]|internet ne radi|nema interneta|vru[ćc]|baterij|memorij|prostor/i;
  function isProblem(text) { return PROBLEM.test(String(text || "")); }
  function parsePlan(text) {
    var s = String(text || ""), ids = [], unknown = [], m, re = /\[[^\[\]]*"[a-z][a-z0-9-]*"[^\[\]]*\]/g;
    while ((m = re.exec(s))) {
      var arr = null; try { arr = JSON.parse(m[0]); } catch (e) { arr = null; }
      if (!Array.isArray(arr)) continue;
      arr.forEach(function (x) { x = String(x || "").trim(); if (!x) return; if (BY[x]) { if (ids.indexOf(x) < 0) ids.push(x); } else if (unknown.indexOf(x) < 0) unknown.push(x); });
    }
    var flat = []; ids.forEach(function (id) { (BY[id].kind === "plan" ? BY[id].steps : [id]).forEach(function (x) { if (flat.indexOf(x) < 0 || BY[x].kind === "check") flat.push(x); }); });
    return { ids: flat, unknown: unknown };
  }
  /* an error from a command -> the area to diagnose ("" when it is not a phone problem) */
  function areaFor(err) {
    var t = String(err || "");
    if (/Could not resolve host|Temporary failure in name resolution|Network is unreachable|Failed to connect|Connection timed out|Connection refused.*:443|SSL connect error|getaddrinfo|ENOTFOUND|EAI_AGAIN/.test(t)) return "net";
    if (/No space left on device|ENOSPC/.test(t)) return "storage";
    if (/(^|\n)Killed\s*$|Out of memory|std::bad_alloc|failed to allocate|signal 9/i.test(t)) return "memory";
    return "";
  }
  /* Chat / NullCloud -> Parallel: the plan waits in Parallel's inbox in Meridian Core */
  function sendPlan(plan) {
    if (!window.MeridianBus) return false;
    var msg = { kind: "doctor-plan", id: "d" + Date.now().toString(36), from: plan.from || "", thread: plan.thread || "", ids: plan.ids || [], area: plan.area || "", note: String(plan.note || "").slice(0, 600), ts: Date.now() };
    /* 3.0.00 through Core: Core opens Parallel for the plan (MeridianBus.work); only an older Core leaves the opening to this app */
    var r = MeridianBus.work ? MeridianBus.work("parallel", msg) : MeridianBus.send("cmd.parallel", msg);
    if (!r || !r.ok) return false;
    if (!MeridianBus.work) { try { if (window.MeridianPhone && MeridianPhone.openApp) MeridianPhone.openApp("com.meridian.parallel"); } catch (e) {} }
    return msg.id;
  }
  function inbox(app, kind) {
    if (!window.MeridianBus) return [];
    /* this app's cmd port: take only the entries of this kind, the rest stay for whoever reads them */
    var out = [];
    MeridianBus.inbox("cmd." + app).forEach(function (e) { if (e.data && e.data.kind === kind) { out.push(e.data); MeridianBus.take("cmd." + app, e.key); } });
    return out;
  }
  function sendResult(plan, text, ok) {
    if (!window.MeridianBus || !plan || !plan.from) return;
    /* back through Core: the asking app is brought back (wake) and Parallel may close again (release, only when Core opened it) */
    try { MeridianBus.send("cmd." + plan.from, ({ kind: "doctor-result", id: plan.id, thread: plan.thread || "", ok: !!ok, text: String(text || "").slice(0, 4000), ts: Date.now(), wake: true, release: true })); } catch (e){}
  }

  /* ------------------------------------------------------------------ Parallel's page: areas, diagnosis, the fix ladder */
  function sfx(n) { try { if (MeridianPage.need("theme.sound")) MeridianPage.need("theme.sound").play(n); } catch (e) {} }   /* Meridian sound: Approve, Fixed, Failed */
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var RISK = { read: "Read-only: changes nothing", low: "Low risk: easy to undo", medium: "Medium risk: changes a system setting (kept so it can be undone)", high: "High risk: cannot be undone by the app" };
  var VIA = { core: "through Meridian Core (no root)", termux: "in Termux", open: "opens an app" };
  function stepHtml(r, state) {
    var h = '<article class="plate stack mdoc-step" data-mdoc="' + E(r.id) + '"><b>' + E(r.title) + '</b><p class="muted">' + E(r.intent) + '</p>';
    if (r.script) h += '<p class="muted">Runs ' + E(VIA[r.via] || r.via) + ':</p><pre class="cmdline mdoc-cmd">' + E(r.script) + '</pre>';
    h += '<p class="' + (r.risk === "high" ? "tuneno" : "muted") + '">' + E(RISK[r.risk] || r.risk) + (r.destructive ? " · destructive" : "") + '</p>';
    if (state && state.out != null) h += '<pre class="cmdline mdoc-out">' + E(String(state.out).slice(-1500)) + '</pre>';
    if (state && state.note) h += '<p class="' + (state.good ? "muted" : "tuneno") + ' mdoc-note" role="status">' + E(state.note) + '</p>';
    if (!state || state.ask) h += '<div class="tools"><button class="btn" type="button" data-mdocgo="' + E(r.id) + '">' + (r.kind === "check" ? "Run check" : r.kind === "open" ? "Open" : "Approve and run") + '</button><button class="ghost" type="button" data-mdocskip="' + E(r.id) + '">Skip</button></div>';
    return h + '</article>';
  }
  function style() {
    if (document.getElementById("mdoc-css")) return;
    var s = document.createElement("style"); s.id = "mdoc-css";
    s.textContent = ".mdoc-areas{display:flex;flex-wrap:wrap;gap:6px}.mdoc-areas button{flex:1 1 30%;min-width:96px;width:auto}"
      + ".mdoc-cmd,.mdoc-out,.mdoc-raw{white-space:pre-wrap;word-break:break-word;max-height:40vh;overflow:auto;margin:0}";
    document.head.appendChild(s);
  }
  function mount(host, opts) {
    opts = opts || {};
    try { style(); } catch (e) {}
    var run = opts.run || {}, S = { area: opts.area || "", diag: null, plan: opts.plan || null, queue: [], states: {}, busy: false, log: [] };
    function toast(t) { try { if (opts.toast) opts.toast(t); } catch (e) {} }
    function paint() {
      var h = '<div class="stack mdoc"><p class="hint">Pick what is wrong. Meridian Doctor reads the phone first (nothing changes), then offers one fix at a time, least disruptive first. Each fix shows its commands and runs only after you approve; then the same checks run again.</p>';
      if (S.plan) h += '<article class="plate stack"><b>Plan from ' + E(S.plan.from === "nullcloud" ? "NullCloud" : "Chat") + '</b>' + (S.plan.note ? '<p class="muted">' + E(S.plan.note) + '</p>' : '') + '<p class="muted">' + E(S.plan.ids.length + " step" + (S.plan.ids.length === 1 ? "" : "s") + ": " + S.plan.ids.join(", ")) + '</p></article>';
      h += '<div class="mdoc-areas">' + AREAS.map(function (a) { return '<button class="' + (S.area === a.id ? "btn" : "ghost") + '" type="button" data-mdocarea="' + a.id + '" title="' + E(a.hint) + '">' + E(a.title) + '</button>'; }).join("") + '</div>';
      if (S.busy && !S.diag) h += '<p class="muted" role="status">Reading the phone…</p>';
      if (S.diag) {
        h += '<article class="plate stack"><b>' + E((AREAS.filter(function (a) { return a.id === S.diag.area; })[0] || {}).title || S.diag.area) + ': ' + (S.diag.ok ? "OK" : "needs a fix") + '</b>'
          + S.diag.findings.map(function (x) { return '<p class="muted">• ' + E(x) + '</p>'; }).join("")
          + '<div class="tools"><button class="ghost" type="button" data-mdocrecheck="1">Check again</button><button class="ghost" type="button" data-mdocraw="1">Show readings</button></div><pre class="cmdline mdoc-raw" hidden>' + E(S.diag.raw || "") + '</pre></article>';
      }
      S.queue.forEach(function (id) { if (BY[id]) h += stepHtml(BY[id], S.states[id]); });
      if (S.diag && !S.diag.ok && !S.queue.length) h += '<p class="tuneno">No fix in the library is left for this. ' + (S.diag.area === "net" ? "Restart the phone, or ask your provider." : "Ask Chat with these readings.") + '</p>';
      if (S.log.length) h += '<article class="plate stack"><b>What ran</b>' + S.log.map(function (x) { return '<p class="muted">' + E(x) + '</p>'; }).join("") + '</article>';
      host.innerHTML = h + '</div>';
    }
    function finish(text, ok) {
      if (S.plan) { sendResult(S.plan, text, ok); S.plan.done = true; }
      if (opts.onDone) try { opts.onDone(text, ok); } catch (e) {}
    }
    function summary() { return (S.diag ? S.diag.findings.join(" ") + "\n" : "") + S.log.join("\n"); }
    function pending() { return S.queue.filter(function (id) { var s = S.states[id]; return !s || s.ask; }); }
    function maybeFinish() { if (!pending().length && S.plan && !S.plan.done) finish(summary(), !!(S.diag && S.diag.ok)); }
    function check(area, then) {
      S.area = area; S.busy = true; S.diag = null; paint();
      diagnose(area, run, function (res) {
        S.busy = false; S.diag = res;
        if (then) then(res); else { S.queue = res.ok ? [] : res.ladder.slice(0, 6); S.states = {}; }
        paint();
        if (res.ok && S.plan && !S.plan.done && !pending().length) finish("Checked " + area + ": " + res.findings.join(" "), true);
      });
    }
    function go(id) {
      var r = BY[id]; if (!r || S.busy) return;
      sfx("approve");
      S.busy = true; S.states[id] = { out: "", note: "Running…" }; paint();
      runRecipe(id, run, function (res) {
        S.busy = false;
        S.log.push((res.ok ? "✓ " : "✗ ") + r.title + (res.unavailable ? " (not available)" : ""));
        if (r.kind !== "fix") { S.states[id] = { out: res.out, note: res.ok ? "Done." : "Did not work.", good: res.ok }; paint(); maybeFinish(); return; }
        S.states[id] = { out: res.out, note: res.ok ? "Done. Checking again…" : "This step failed.", good: res.ok }; paint();
        var area = S.diag ? S.diag.area : r.area, before = S.diag ? S.diag.findings : [];
        diagnose(area, run, function (after) {
          var worked = res.ok && after.ok;
          record(area, before, id, worked);
          S.diag = after;
          S.states[id].note = worked ? "Fixed: the checks pass now." : res.ok ? "It ran, but the problem is still there. Next fix below." : "This step failed. Next fix below.";
          S.states[id].good = worked;
          sfx(worked ? "fixed" : "fail");
          if (worked) {
            S.queue = S.queue.filter(function (x) { return S.states[x] || BY[x].kind !== "fix"; });
            if (!pending().length && !S.done) { S.done = true; finish(r.title + " fixed it. " + after.findings.join(" "), true); }
          } else {
            after.ladder.forEach(function (x) { if (S.queue.indexOf(x) < 0 && pending().length < 5) S.queue.push(x); });
          }
          paint(); maybeFinish();
        });
      });
    }
    host.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-mdocarea],[data-mdocgo],[data-mdocskip],[data-mdocrecheck],[data-mdocraw]"); if (!b) return;
      if (b.hasAttribute("data-mdocarea")) { check(b.getAttribute("data-mdocarea")); return; }
      if (b.hasAttribute("data-mdocgo")) { go(b.getAttribute("data-mdocgo")); return; }
      if (b.hasAttribute("data-mdocskip")) { var sid = b.getAttribute("data-mdocskip"); S.log.push("– Skipped " + (BY[sid] ? BY[sid].title : sid)); S.states[sid] = { note: "Skipped." }; paint(); maybeFinish(); return; }
      if (b.hasAttribute("data-mdocrecheck")) { if (S.diag) check(S.diag.area); return; }
      if (b.hasAttribute("data-mdocraw")) { var pre = host.querySelector(".mdoc-raw"); if (pre) pre.hidden = !pre.hidden; }
    });
    if (S.plan && S.plan.ids.length) {
      S.queue = S.plan.ids.filter(function (id) { return BY[id]; });
      var first = S.queue.map(function (id) { return BY[id].area; })[0] || S.plan.area || "net";
      check(first, function (res) { S.diag = res; });
    } else if (S.area) check(S.area);
    else paint();
    return { check: check, state: S };
  }

  window.MeridianDoctor = {
    version: VERSION, areas: AREAS, checks: CHECKS, recipes: R, recipe: function (id) { return BY[id] || null; },
    rules: RULES, facts: facts, diagnose: diagnose, runRecipe: runRecipe, record: record, learned: logGet, order: order,
    skill: skill, isProblem: isProblem, parsePlan: parsePlan, areaFor: areaFor,
    sendPlan: sendPlan, inbox: inbox, sendResult: sendResult, mount: mount, familyPkgs: FAMILY_PKGS
  };
})();
