/* MERIDIAN_PHONE_DO  meridian-phone-do.js (phone/device-actions): the ask phone.do, in all five apps.

   The device actions Meridian already has, by name. Each one runs the way its button runs it: through Core's typed
   operations (phone/elevation Ops and Scripts, which check the caller and every argument), this app's internet switch, or
   the app's own bridge. Whatever asks the owner today (a native dialog, Android's own screen) asks here too; this file adds
   no way around it. The answer says what the phone says afterwards, never what was hoped for.

     MeridianEngines.ask("phone", "do", { do, on, app, which, text }) -> output { verdict, text, did, evidence }
       do        an action of ACTIONS, or "list": what can be done from this app (nothing is changed)
       verdict   done (read back) | sent (Android took it, nothing reads it back) | declined (the owner said no) |
                 failed | not-here (another app of the family does it; the text says which) */
(function (W) {
  "use strict";
  if (!W.MeridianEngines) return;
  var APP = String(W.MERIDIAN_APP || "core");
  var PKG = { core: "com.meridian.core", chat: "com.meridian.chat", gaming: "com.meridian.shell.gaming", parallel: "com.meridian.parallel", nullcloud: "com.meridian.nullcloud", glegoo: "com.meridian.glegoo" };
  var NAME = { core: "Core", chat: "Chat", gaming: "Gaming", parallel: "Parallel", nullcloud: "NullCloud", glegoo: "GleGoo" };
  function has(n) { return !!(W.MeridianPhone && typeof W.MeridianPhone[n] === "function"); }
  function res(verdict, text, evidence) { return { verdict: verdict, text: text, evidence: evidence || "" }; }

  /* one of Core's operations. Each prints the setting as the phone has it afterwards ("WIFI=1"): is, the line that proves it */
  function op(name, args, good, is) {
    if (!W.MeridianCap || !W.MeridianCap.has("shell") || !W.MeridianExec) return Promise.resolve(res("failed", "This needs Meridian Core's helper, and it is not running. Open Core and start it."));
    return W.MeridianExec.opP(name, args).then(function (r) {
      if (r.declined) return res("declined", "You cancelled it, so nothing was changed.");
      if (!r.ok) return res("failed", "Core did not do it: " + (String(r.why || "").replace(/[.\s]+$/, "") || "no reason given") + ".");
      var out = r.out.trim().slice(0, 200);
      return is.test(out) ? res("done", good, "read back: " + out) : res("failed", "Core sent it, but the phone does not show the change.", "read back: " + (out || "nothing"));
    });
  }
  function net(name, good, is) { return function () { return op(name, [], good, is); }; }
  var DOCTOR = ["parallel"];
  /* id -> { say: what it does, apps: who may do it (Core's Scripts.allowed for its operations), needs, run(input) } */
  var ACTIONS = {
    "free-memory": { say: "free memory by closing background apps", apps: ["chat", "parallel", "gaming"], run: function () {
      if (!W.MeridianStopApps) return res("failed", "The part that closes apps is not on this page.");
      return W.MeridianStopApps.run({ how: "kill", running: false, what: "Release RAM" }).then(function (r) {
        return r.ok ? res("done", r.msg.replace(/ · /g, ", ") + ".", r.after != null ? "free memory before " + r.before + " kB, after " + r.after + " kB" : "Core counted the apps it closed") : res("failed", r.msg);
      });
    } },
    "internet": { say: "switch the internet on or off for this app", on: true, apps: ["chat", "gaming", "parallel", "nullcloud"], run: function (q) {
      if (typeof W.MeridianNetSet !== "function" || !W.MeridianNet) return res("failed", "This app's internet switch does not answer.");
      var s = W.MeridianNetSet(q.on), is = !!s && s.app !== false;
      if (is !== q.on) return res("failed", "The switch did not change.");
      return res("done", "The internet is " + (q.on ? "on" : "off") + " for " + NAME[APP] + (q.on && s.online === false ? ", but the whole family is switched off in Core" : "") + ".", "read back: " + (is ? "on" : "off"));
    } },
    "wifi-on": { say: "turn Wi-Fi on", apps: DOCTOR, run: net("doctor.wifiOn", "Wi-Fi is on.", /^WIFI=[1-9]/m) },
    "wifi-restart": { say: "turn Wi-Fi off and on again", apps: DOCTOR, run: net("doctor.wifiCycle", "Wi-Fi was turned off and on again.", /^WIFI=[1-9]/m) },
    "data-on": { say: "turn mobile data on", apps: DOCTOR, run: net("doctor.dataOn", "Mobile data is on.", /^DATA=1/m) },
    "data-restart": { say: "turn mobile data off and on again", apps: DOCTOR, run: net("doctor.dataCycle", "Mobile data was turned off and on again.", /^DATA=1/m) },
    "airplane-off": { say: "turn airplane mode off", apps: DOCTOR, run: net("doctor.airplaneOff", "Airplane mode is off.", /^AIRPLANE=0/m) },
    "battery-saver": { say: "turn Android's battery saver on or off", on: true, apps: ["gaming", "parallel"], run: function (q) { return op("tune.power", [q.on ? "1" : "0"], "Battery saver is " + (q.on ? "on" : "off") + ".", q.on ? /^NOW=1/m : /^NOW=0/m); } },
    "open-app": { say: "open one of the Meridian apps", app: true, apps: ["chat", "gaming", "parallel", "nullcloud"], run: function (q) {
      if (!has("openApp")) return res("failed", "This page cannot open another app.");
      if (has("appInstalled") && !W.MeridianPhone.appInstalled(PKG[q.app])) return res("failed", NAME[q.app] + " is not installed.");
      W.MeridianPhone.openApp(PKG[q.app]); return res("sent", "Opened " + NAME[q.app] + ".", "Android took the request");
    } },
    "open-settings": { say: "open Android's settings", apps: ["chat", "gaming", "parallel"], run: function (q) {
      if (!has("openDeviceSettings")) return res("failed", "This page cannot open Android's settings.");
      W.MeridianPhone.openDeviceSettings(q.which === "developer" ? "developer" : ""); return res("sent", "Android's " + (q.which === "developer" ? "developer options" : "settings") + " are open.", "Android took the request");
    } },
    "copy": { say: "copy a text", text: true, apps: ["chat", "gaming", "parallel", "nullcloud"], run: function (q) {
      var n = has("clip") ? "clip" : has("copy") ? "copy" : ""; if (!n) return res("failed", "This page cannot copy.");
      W.MeridianPhone[n](String(q.text)); return res("sent", "Copied.", "Android took the text");
    } }
  };
  function owners(a) { var l = a.apps.map(function (x) { return NAME[x]; }); return l.length > 1 ? l.slice(0, -1).join(", ") + " or " + l[l.length - 1] : l[0]; }

  function act(input) {
    var id = String(input.do || "");
    if (id === "list") {
      var here = Object.keys(ACTIONS).filter(function (k) { return ACTIONS[k].apps.indexOf(APP) >= 0; });
      return { verdict: "done", text: here.length ? "From " + NAME[APP] + " I can " + here.map(function (k) { return ACTIONS[k].say; }).join("; ") + "." : NAME[APP] + " has no device action of its own.", did: "list", actions: here, evidence: "nothing was changed" };
    }
    var a = Object.prototype.hasOwnProperty.call(ACTIONS, id) ? ACTIONS[id] : null;
    if (!a) throw new Error("there is no device action called " + id.slice(0, 40));
    if (a.on && typeof input.on !== "boolean") throw new Error(id + " needs on: true or false");
    if (a.app && !Object.prototype.hasOwnProperty.call(PKG, String(input.app))) throw new Error(id + " needs one of Meridian's apps");
    if (a.text && !String(input.text || "").trim()) throw new Error(id + " needs a text");
    if (a.apps.indexOf(APP) < 0) return Object.assign(res("not-here", "I can't " + a.say + " from " + NAME[APP] + ": " + owners(a) + " can. Ask me there."), { did: id });
    return Promise.resolve(a.run(input)).then(function (r) { r.did = id; return r; });
  }
  W.MeridianEngines.answer("phone", "do", act);
})(typeof window !== "undefined" ? window : globalThis);
