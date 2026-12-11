/* meridian-labs-knowledge.js: the knowledge tree, read by Labs (window.MeridianLabsKnowledge).
   The tree (Core's knowledge pack, MeridianCards / MERIDIAN_KNOWLEDGE_DATA) holds the phone problems the owner solved for
   people: each card has a problem, its symptoms, the method and a status. Labs turns that into four things:
     where        each card is placed on the parts of the Android map it is about (kernel, a HAL, SELinux, the bootloader...)
     what         per part: fixed (proven: proven on a device; verified: a checked answer), open (inbox: not reviewed or not
                  solved yet), how-to (method cards)
     test         a card's symptoms (an error line, a log message, a property) become one phone test, kt.symptoms: the logs
                  and properties of this phone are searched for every symptom; a hit is FAIL and names the card and its fix
     how          the commands in a card are split: read-only ones (getprop, logcat, dmesg, cat, ls, dumpsys, service list,
                  lshal, uname, getenforce...) Labs may run on its own; anything that writes, flashes, mounts, changes
                  SELinux or reboots is shown as a manual step and never run by Labs
   What Labs finds goes back next to the card on this phone ("seen here" with the date), kept apart from the card's own
   status: a symptom seen on this phone is not a proof of the card's fix. */
(function (W) {
  "use strict";
  var D = W.document, SEEN = "m-labs-kt";
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  /* each part of the map and the words that put a card on it (title, problem, symptoms) */
  var KW = {
    bootloader: /bootloader|fastboot|\bodin\b|download mode|oem unlock|\bfrp\b|\babl\b|\bxbl|anti-?rollback|\barb\b|preloader|\bbrick/i,
    "hw-board": /test ?points?|\bedl\b|\bbrom\b|preloader|firehose|9008|usb_boot|force_download|\bda\b (file|agent)|hard ?brick/i, "hw-flex": /\bflex\b|volume (key|button|pad)|power (key|button)|key combo/i,
    "hw-power": /battery (swell|drain|dead)|charging port|usb port|dead usb/i, "hw-screen": /(replacement|new) (screen|panel|display)|digitizer/i, "hw-radio": /antenna|sim tray|\besim\b|euicc/i, avb: /vbmeta|verified boot|\bavb\b|dm-verity|\bverity\b/i,
    partitions: /fstab|super\.img|dynamic partition|lpunpack|\bslot (a|b)\b|a\/b (device|phone|slot)/i,
    gki: /\bkernel\b|\bgki\b|uname|boot\.img|init_boot|kernel panic/i, "vendor-modules": /\.ko\b|kernel module|insmod|modprobe|vendor_dlkm|vermagic/i,
    devicetree: /device ?tree|\bdtbo?\b|\.dtsi?\b/i, kconfig: /defconfig|kconfig|\bCONFIG_[A-Z0-9_]+/,
    "drv-display": /\bpanel\b|display (driver|flicker|black)|screen (flicker|tearing|black)|refresh rate/i, "drv-gpu": /adreno|\bmali\b|xclipse|\bkgsl\b|gpu driver/i,
    "drv-input": /touch ?screen|touch (not|doesn|stopp)|ghost touch/i, "drv-power": /\bpmic\b|regulator|fuel gauge|charging (stops|slow|not)/i,
    "drv-wifi": /wlan driver|wifi driver|qcacld/i, "drv-storage": /\bufs\b|emmc|storage (corrupt|error)/i,
    "hal-camera": /camera/i, "hal-audio": /\baudio\b|speaker|microphone|\bmic\b|earpiece|sound (not|stops|crackl)/i, "hal-sensors": /sensor|accelerometer|gyro|proximity|auto.?rotate/i,
    "hal-power": /power ?hal|power profile|performance mode|cpu boost/i, "hal-thermal": /thermal|overheat|throttl/i, "hal-health": /battery|charger|charging/i,
    "hal-vibrator": /vibrat|haptic/i, "hal-usb": /\busb\b|\bmtp\b|\botg\b/i, "hal-gnss": /\bgps\b|gnss|location fix/i,
    "hal-radio": /\bril\b|baseband|\bimei\b|sim card|mobile data|volte|\bims\b|no (signal|service)|apn/i, "hal-wifi": /wi-?fi|hotspot|wpa_supplicant/i,
    "hal-bt": /bluetooth/i, "hal-nfc": /\bnfc\b/i, "hal-graphics": /surfaceflinger|hwcomposer|gralloc|vulkan|opengl|egl/i,
    "hal-keymint": /keystore|keymint|gatekeeper|play integrity|safetynet|attestation/i, "hal-biometrics": /fingerprint|face unlock|biometric/i,
    init: /\binit\b.*\.rc|\.rc\b|bootloop|boot loop|stuck (on|at) (the )?(boot|logo)|init\.svc/i, ueventd: /ueventd/i,
    daemons: /surfaceflinger|audioserver|cameraserver|system_server|zygote|\blmkd\b|\bvold\b/i,
    selinux: /selinux|sepolicy|\bavc\b|permissive|enforcing|file_contexts/i, vintf: /vintf|compatibility matrix|manifest\.xml/i,
    props: /build\.prop|getprop|setprop|\bro\.[a-z]+\.[a-z]/i, apex: /\bapex\b/i, apk: /\bapk\b|force clos|keeps stopping|app crash|\banr\b/i,
    blobs: /proprietary|vendor blobs?|extract-files/i, soong: /android\.bp|\bsoong\b|\blunch\b|breakfast|brunch|repo sync|device\.mk|boardconfig/i,
    ota: /\bota\b|payload\.bin|sideload|update_engine|\btwrp\b|custom recovery|\brecovery\b/i, "fw-modem": /modem firmware|baseband (firmware|version)/i,
    features: /privapp|permissions xml|hardware feature/i, overlays: /\boverlay\b|\brro\b/i
  };
  var READONLY = /^(getprop|logcat\s+-d|logcat\s+-b|dmesg|cat|ls|grep|head|tail|wc|dumpsys|service\s+(list|check)|lshal|uname|getenforce|id|df|ps|top\s+-n\s*1|pm\s+list|cmd\s+package\s+list|lsmod|find|stat|file|readelf|md5sum|sha256sum|which|command\s+-v|zcat\s+\/proc\/config\.gz)\b/;
  var CHANGES = /(^|\s)(rm|dd|mv|cp|chmod|chown|setprop|setenforce|mount|umount|reboot|fastboot|odin|flash|magisk|su\s+-c|pm\s+(uninstall|disable|clear|grant)|settings\s+put|wipe|format|mkfs|echo\s+.*>|tee)\b|>\s*\/|>>/;
  function cards() { try { if (W.MeridianCards && W.MeridianCards.cards) { var c = W.MeridianCards.cards(); if (c && c.length) return c; } } catch (e) { } var K = W.MERIDIAN_KNOWLEDGE_DATA; return K && Array.isArray(K.cards) ? K.cards : []; }
  function text(c) { return [c.title, c.problem, c.symptoms].join(" \n "); }
  /* a card about a phone: its area or category, or phone words in it (a GPU card about llama.cpp on a PC is not) */
  var PHONE = /android|phone|galaxy|samsung|pixel|xiaomi|oneplus|lineage|\brom\b|\bgsi\b|twrp|magisk|kernelsu|recovery|fastboot|odin|\badb\b|vendor|treble|one ui|exynos|snapdragon|mediatek|g0335d|tablet|apk\b/i;
  function aboutPhone(c) { if (c.area === "android" || /root-roms|termux-android|mobile/.test(c.cat || "")) return true; if (c.area === "localai" || c.area === "windows") return /android|phone|termux|galaxy|pixel/i.test(text(c)); return PHONE.test(text(c)); }
  function partsOf(c) { if (!aboutPhone(c)) return []; var t = text(c), out = []; Object.keys(KW).forEach(function (k) { if (KW[k].test(t)) out.push(k); }); return out.slice(0, 4); }
  function bucket(c) { return c.status === "proven" || c.status === "verified" ? "fixed" : c.status === "inbox" ? "open" : c.status === "method" ? "howto" : "other"; }
  /* what a symptom looks like in a log: quoted or code text with an error shape, not a command */
  /* generic phrases match everything, so they are not a symptom of one problem */
  var GENERIC = /^(command not found|permission denied|no such file or directory|not found|operation not permitted|error|failed|access denied|segmentation fault)\.?$/i;
  function signatures(c) {
    var src = [c.symptoms, c.problem].join(" \n ") + " \n " + (String(c.body || "").match(/```[\s\S]*?```|`[^`\n]+`/g) || []).join(" \n "), out = [], re = /`([^`\n]{12,160})`|"([^"\n]{12,160})"|'([^'\n]{14,160})'|^\s*([A-Za-z][\w.\/ -]{2,40}: [^\n]{8,140})$/gm, m;
    while ((m = re.exec(src))) { var s = (m[1] || m[2] || m[3] || m[4] || "").trim().replace(/^```\w*/, "").trim();
      if (!s || /^(adb|fastboot|su|cd|pkg|apt|pip|python3?|git|sudo|chmod|mount|echo|cat|ls|termux|bash|sh|export|make|curl|wget|getprop|setprop|dumpsys|logcat|grep)\b/.test(s)) continue;
      if (/[`$|&;<>]|\s-{1,2}[a-z]/.test(s)) continue;   /* a command line, not a message */
      if (!/[a-z]{3}/i.test(s) || !/error|fail|denied|not found|crash|fatal|cannot|can't|unable|exception|refus|invalid|missing|no such|timed? ?out|abort|panic/i.test(s) || GENERIC.test(s) || s.split(/\s+/).length < 3) continue;
      if (out.indexOf(s) < 0) out.push(s); }
    return out.slice(0, 4);
  }
  function commands(c) {
    var body = String(c.body || ""), raw = [], m, re = /```[a-z]*\n([\s\S]*?)```|`([^`\n]{3,200})`/g;
    while ((m = re.exec(body))) { (m[1] ? m[1].split("\n") : [m[2]]).forEach(function (l) { l = l.replace(/^\s*[$#]\s*/, "").trim(); if (l && raw.indexOf(l) < 0 && /^[a-z]/i.test(l) && l.length < 220) raw.push(l); }); }
    var adb = function (l) { return l.replace(/^adb\s+(-s\s+\S+\s+)?shell\s+/, ""); };
    return { test: raw.map(adb).filter(function (l) { return READONLY.test(l) && !CHANGES.test(l); }).slice(0, 8), manual: raw.filter(function (l) { return !(READONLY.test(adb(l)) && !CHANGES.test(adb(l))); }).slice(0, 10) };
  }
  function answer(c) { var m = /\*\*Answer:\*\*\s*([^\n]+)/.exec(String(c.body || "")); return m ? m[1].replace(/\s+/g, " ").slice(0, 300) : (c.icm && c.icm.method ? String(c.icm.method).slice(0, 300) : ""); }
  var IDX = null, AT = 0;
  function index() {
    var cs = cards(); if (IDX && IDX.n === cs.length && Date.now() - AT < 600000) return IDX;
    var by = {}, all = [];
    cs.forEach(function (c) { var ps = partsOf(c); if (!ps.length) return;
      var e = { id: c.id, title: c.title, status: c.status, bucket: bucket(c), parts: ps, sigs: signatures(c), cmd: commands(c), answer: answer(c), area: c.area };
      all.push(e); ps.forEach(function (p) { (by[p] = by[p] || []).push(e); }); });
    IDX = { n: cs.length, by: by, all: all }; AT = Date.now(); return IDX;
  }
  function seen() { try { return JSON.parse(W.localStorage.getItem(SEEN) || "{}") || {}; } catch (e) { return {}; } }
  /* 3.0.20 what Labs finds goes to Core (the "labs-tree" learner: this card's symptom was seen on this phone); the local copy is
     only the map's cache for drawing, never the store */
  function mark(id, rec) {
    var s = seen(); s[id] = rec; try { W.localStorage.setItem(SEEN, JSON.stringify(s)); } catch (e) { }
    try { if (W.MeridianMind && typeof W.MeridianMind.outcome === "function") W.MeridianMind.outcome({ learner: "labs-tree", action: "symptom-seen", ctx: String(id), reward: 1, evidence: "seen on this phone: " + String(rec && rec.found || "").slice(0, 160) }); } catch (e) { }
  }
  function summary(part) { var es = (index().by[part] || []), c = { fixed: 0, open: 0, howto: 0, other: 0, proven: 0 }; es.forEach(function (e) { c[e.bucket]++; if (e.status === "proven") c.proven++; }); c.total = es.length; return c; }

  /* the phone test: every card's symptoms searched in this phone's logs and properties */
  function addTest() {
    var EN = W.MeridianLabsEngine; if (!EN || !EN.add) return;
    EN.add({ id: "kt.symptoms", area: "Known problems (knowledge tree)", name: "Problems from the knowledge tree, looked for on this phone", env: "device", needs: "shell", on: function (t) { return t.kind === "phone"; },
      why: "Every phone card's symptoms (an error line, a log message, a property) are searched in this phone's log buffers, kernel log and properties. A hit names the card and its fix; it does not apply the fix.",
      run: function () {
        var ix = index(), withSig = ix.all.filter(function (e) { return e.sigs.length; });
        if (!ix.n) return Promise.resolve({ status: "BLOCKED", evidence: "NONE", detail: "The knowledge tree is not here yet: Meridian Core shares it with the apps (open Core once).", log: "" });
        if (!withSig.length) return Promise.resolve({ status: "NOT TESTED", evidence: "NONE", detail: ix.all.length + " phone cards, but none names a symptom that can be searched for in a log.", log: "" });
        var X = W.MeridianExec, lv = W.MeridianCap ? W.MeridianCap.level() : "none";
        if (!X || lv === "none") return Promise.resolve({ status: "BLOCKED", evidence: "NONE", detail: "Needs Meridian Core's helper (the shell user) to read the phone's logs.", log: "" });
        return X.runP("logcat -d -b all 2>/dev/null | tail -n 8000; echo __DM; dmesg 2>/dev/null | tail -n 3000; echo __GP; getprop", "shell").then(function (r) {
          if (r.via === "none") return { status: "BLOCKED", evidence: "NONE", detail: r.why, log: "" };
          var hay = String(r.out || "").toLowerCase(), hits = [], when = Date.now();
          withSig.forEach(function (e) { var s = e.sigs.filter(function (g) { return hay.indexOf(g.toLowerCase()) >= 0; })[0]; if (s) { hits.push({ e: e, s: s }); mark(e.id, { at: when, found: s }); } else { var old = seen()[e.id]; if (old && old.found) mark(e.id, { at: when, found: "", was: old.found }); } });
          var log = hits.map(function (h) { return "FOUND  \"" + h.s + "\"  →  " + h.e.title + "  [" + h.e.status + "]" + (h.e.answer ? "\n       fix: " + h.e.answer : ""); }).join("\n\n");
          return { status: hits.length ? "FAIL" : "PASS", evidence: "DEVICE", detail: hits.length ? hits.length + " known problems found on this phone, each with its card and fix (Labs › Build › The whole phone lists them by part)" : withSig.length + " cards' symptoms searched (" + withSig.reduce(function (a, e) { return a + e.sigs.length; }, 0) + " patterns): none found in the logs or properties", log: log || "Searched for:\n" + withSig.slice(0, 40).map(function (e) { return e.sigs.join(" | ") + "   (" + e.title + ")"; }).join("\n") };
        });
      } });
  }

  /* the map's part: its cards, and their read-only commands to run */
  var OUT = {};
  function partHtml(part) {
    var es = index().by[part] || []; if (!es.length) return '<p class="lte-fine">Knowledge tree: no cards about this part yet.</p>';
    var c = summary(part), sn = seen();
    return '<details class="lk"><summary>Knowledge tree: <b>' + c.fixed + ' fixed</b>' + (c.proven ? ' (' + c.proven + ' proven on a device)' : '') + ' · ' + c.open + ' open · ' + c.howto + ' how-to</summary>'
      + es.slice(0, 25).map(function (e) { var s = sn[e.id];
        return '<div class="lbx-item"><div class="lbx-it"><b>' + E(e.title) + '</b><span><span class="lte-st ' + (e.bucket === "fixed" ? "ok" : e.bucket === "open" ? "bl" : "nt") + '">' + E(e.status) + '</span>' + (s ? (s.found ? ' <span class="lte-st er">seen on this phone ' + new Date(s.at).toLocaleDateString() + '</span>' : ' <span class="lte-st ok">not seen on this phone</span>') : '') + '</span></div>'
          + (e.answer ? '<p class="lte-fine">' + E(e.answer) + '</p>' : '')
          + (e.sigs.length ? '<p class="lte-fine">Symptoms Labs looks for: ' + e.sigs.map(function (x) { return '<code>' + E(x) + '</code>'; }).join(" · ") + '</p>' : '')
          + (e.cmd.test.length ? '<p class="lte-fine">Read-only checks Labs can run:</p>' + e.cmd.test.map(function (x, i) { var k = e.id + "#" + i; return '<div class="lbx-row"><code class="lbx-mono">' + E(x) + '</code><button type="button" class="lbx-mini" data-lk="run" data-k="' + E(k) + '">Run</button></div>' + (OUT[k] ? '<pre class="lbx-out">' + E(OUT[k]) + '</pre>' : ''); }).join("") : '')
          + (e.cmd.manual.length ? '<details><summary>Manual steps (Labs never runs these)</summary><pre class="lbx-out">' + E(e.cmd.manual.join("\n")) + '</pre></details>' : '') + '</div>'; }).join("")
      + (es.length > 25 ? '<p class="lte-fine">' + (es.length - 25) + ' more cards about this part.</p>' : '') + '</details>';
  }
  D.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-lk="run"]'); if (!b) return;
    var k = b.getAttribute("data-k"), id = k.split("#")[0], i = Number(k.split("#")[1]), e = index().all.filter(function (x) { return x.id === id; })[0]; if (!e) return;
    var cmd = e.cmd.test[i]; if (!cmd || !READONLY.test(cmd) || CHANGES.test(cmd)) return;
    OUT[k] = "Running…"; repaint();
    var X = W.MeridianExec, lv = W.MeridianCap ? W.MeridianCap.level() : "none";
    (X && lv !== "none" ? X.runP(cmd + " 2>&1 | head -n 200", "shell") : Promise.resolve({ via: "none", why: "Needs Meridian Core's helper." })).then(function (r) { OUT[k] = r.via === "none" ? r.why : (String(r.out || "") + (r.err ? "\n" + r.err : "")).trim() || "(no output)"; repaint(); });
  });
  function repaint() { try { if (W.MeridianAndroidGen && D.getElementById("agroot")) { var el = D.getElementById("agroot"), t = D.createElement("div"); t.innerHTML = W.MeridianAndroidGen.html(); el.replaceWith(t.firstChild); } } catch (e) { } }
  function boot() { addTest(); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
  W.MeridianLabsKnowledge = { index: index, summary: summary, partHtml: partHtml, signatures: signatures, commands: commands, partsOf: partsOf, seen: seen, readOnly: function (c) { return READONLY.test(c) && !CHANGES.test(c); } };
})(window);
