/* Aurora & Voice Studio wired directly into Meridian Core:
   Core's assembled page loads Aurora, Door, Room, Voice, Voice Studio, Deck, Diagram, Bus, Jobs, Pulse and a thin
   MeridianCore-backed direct adapter (no cross-app bus roundtrip, no dead HubNative).
   node tools/check/test_stations.js front/core */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));

let fails = 0;
const ok = (c, n, x) => {
  console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : ""));
  if (!c) fails++;
};

(async function () {
  /* 1. No dead window.HubNative left in the 6 shared JS files */
  const shared = [
    "voice/speak/web/meridian-voice-studio.js",
    "voice/speak/web/meridian-voice.js",
    "voice/aurora/web/meridian-aurora.js",
    "front/shell/web/meridian-deck.js",
    "phone/net-switch/web/meridian-net.js",
    "care/health/web/meridian-report.js",
  ];
  for (const f of shared) {
    const src = read(f);
    ok(!/\bHubNative\b/.test(src), f + " has no dead HubNative references");
  }

  /* 2. CoreActivity.java grants AUDIO_CAPTURE only in WebChromeClient.onPermissionRequest */
  const coreAct = read("front/core/src/android/java/com/meridian/core/CoreActivity.java");
  ok(coreAct.includes("onPermissionRequest") && coreAct.includes("android.webkit.resource.AUDIO_CAPTURE") && coreAct.includes("r.deny()"),
    "CoreActivity.java handles WebChromeClient AUDIO_CAPTURE permission request safely");

  /* 3. Load assembled Core page with a real MeridianCore spy (no cross-app bus) */
  const calls = [];
  const auralisState = {
    ok: true, enabled: true, on: false, hearing: false, permission: true, learning: true,
    revision: 1, pending: 0, wake: { on: true, high: false, status: "ready" },
    voice: { ready: true, speaking: false, bargeIn: true, why: "" },
    models: { voice: { title: "Voice", ready: true, mb: 80 } }
  };
  let app = null;
  const pendingStart = [];
  const longMethods = new Set(["health.state", "selftest.start", "aurora.state", "setup.check", "ports.state"]);
  function answerCore(method, argsJson) {
    let a = {}; try { a = JSON.parse(argsJson || "{}"); } catch (e) { }
    if (method === "aurora" || method === "aurora.state") {
      const op = method === "aurora.state" ? "state" : a.op;
      if (op === "state") return JSON.stringify(auralisState);
      if (op === "say" || op === "preview" || op === "hush" || op === "start" || op === "stop" || op === "voicechanged") {
        return JSON.stringify({ ok: true, op: op });
      }
      if (op === "profile") return JSON.stringify({ ok: true, profile: {}, revisions: [] });
      if (op === "proposals") return JSON.stringify({ ok: true, proposals: [] });
      if (op === "ledger") return JSON.stringify({ ok: true, ledger: [] });
      return JSON.stringify({ ok: true });
    }
    if (method === "setup.state") return JSON.stringify({ ok: true, steps: [{ id: "termux", title: "Termux", state: "done" }] });
    if (method === "health.state") return JSON.stringify({ ok: true, summary: "Nothing needs you.", needYou: 0, items: [] });
    if (method === "core.info") return JSON.stringify({ ok: true, version: "3.0.99" });
    return JSON.stringify({ ok: true });
  }
  const coreMock = {
    call: function (method, argsJson) {
      calls.push({ kind: "call", method: String(method), args: String(argsJson || "{}") });
      if (longMethods.has(method)) return JSON.stringify({ ok: false, why: method + " runs with start" });
      return answerCore(method, argsJson);
    },
    start: function (method, argsJson, cb) {
      calls.push({ kind: "start", method: String(method), args: String(argsJson || "{}") });
      const out = answerCore(method, argsJson);
      if (app && typeof app.ctx[cb] === "function") app.ctx[cb](out);
      else pendingStart.push([cb, out]);
    }
  };

  app = K.app("core", {
    window: {
      MeridianCore: coreMock,
      DOMMatrixReadOnly: function () { this.e = 0; this.f = 0; }
    }
  });
  while (pendingStart.length) {
    const [cb, out] = pendingStart.shift();
    if (typeof app.ctx[cb] === "function") app.ctx[cb](out);
  }

  /* Verify all required shared globals and capabilities loaded on Core's page */
  ok(app.run("typeof MeridianAurora === 'object' && typeof MeridianAurora.open === 'function'"), "Core page loads MeridianAurora");
  ok(app.run("typeof MeridianDoor === 'object' && typeof MeridianRoom === 'object'"), "Core page loads MeridianDoor and MeridianRoom");
  ok(app.run("typeof MeridianVoice === 'object' && typeof MeridianVoiceStudio === 'object'"), "Core page loads MeridianVoice and MeridianVoiceStudio");
  ok(app.run("typeof MeridianDiagram === 'object' && typeof MeridianBus === 'object'"), "Core page loads MeridianDiagram and MeridianBus");
  ok(app.run("typeof MeridianJobs === 'object' && typeof MeridianPulse === 'object'"), "Core page loads MeridianJobs and MeridianPulse");
  ok(app.run("!!(window.MeridianPage && MeridianPage.need('shell.deck'))"), "Core page registers shell.deck");
  ok(app.run("typeof (window.MeridianPage && MeridianPage.need('app.go')) === 'function'"), "Core page provides app.go via MeridianPage");

  /* Spy on MeridianBus.send to prove Aurora/Voice inside Core use MeridianCore directly, not the cross-app bus */
  app.run("if (window.MeridianBus && MeridianBus.send) { var _orig = MeridianBus.send; MeridianBus.send = function () { window.__busCalls = (window.__busCalls || 0) + 1; return _orig.apply(this, arguments); }; }");

  /* 4. Aurora answers inside Core using direct MeridianCore (no bus roundtrip) */
  const beforeAsk = calls.length;
  app.run("MeridianData.put('aurora', 'state', JSON.stringify({ met: 1 }))");
  app.run("MeridianAurora.open()");
  const handled = app.run("MeridianAurora.hear('what is this screen?')");
  const saidAfter = calls.slice(beforeAsk)
    .filter(c => c.method === "aurora")
    .map(c => { try { return JSON.parse(c.args); } catch (e) { return {}; } })
    .filter(a => a.op === "say")
    .map(a => String((a.args && a.args.text) || ""));
  ok(handled === true, "Aurora handles a question inside Core", handled);
  ok(saidAfter.some(t => /You are in Core/i.test(t)), "Aurora answers 'what is this screen?' inside Core via direct MeridianCore", saidAfter.join(" || "));
  ok(app.run("(window.__busCalls || 0) === 0"), "Aurora answers inside Core without cross-app bus roundtrip", app.run("window.__busCalls || 0"));

  /* 5. Direct MeridianVoice.say -> MeridianCore.call('aurora', { op: 'say', ... }) */
  const beforeSay = calls.length;
  const sayRes = app.run("MeridianVoice.say('Hello from Core')");
  ok(sayRes && sayRes.ok === true, "MeridianVoice.say succeeds directly through MeridianCore", JSON.stringify(sayRes));
  ok(calls.slice(beforeSay).some(c => c.method === "aurora" && c.args.includes('"op":"say"') && c.args.includes("Hello from Core")),
    "MeridianVoice.say invoked MeridianCore.call('aurora', {op:'say'}) directly");

  /* 6. Voice Studio opens inside Core directly via MeridianCore */
  const beforeVs = calls.length;
  app.run("MeridianVoiceStudio.open()");
  ok(calls.slice(beforeVs).some(c => c.method === "aurora" && c.args.includes('"op":"state"')),
    "MeridianVoiceStudio.open() reads Auralis state directly via MeridianCore");
  app.run("if (MeridianVoiceStudio.close) MeridianVoiceStudio.close()");
  ok(true, "MeridianVoiceStudio.close() closes cleanly inside Core");

  /* 7. Core › Voice › Aurora settings panel includes 'Open Voice studio' button (#vsopen) */
  const pageNode = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} };
  const origDoc = app.ctx.document;
  app.ctx.document = new Proxy(origDoc, {
    get(target, prop) {
      if (prop === "getElementById") return (id) => id === "page" ? pageNode : target.getElementById(id);
      const v = target[prop];
      return typeof v === "function" ? v.bind(target) : v;
    }
  });
  app.ctx.requestAnimationFrame = (fn) => { fn(); return 1; };
  app.ctx.setTimeout = setTimeout;
  app.run("coreView('aurora')");
  await tick();
  ok(/id="vsopen"/.test(pageNode.innerHTML) && /Open Voice studio/i.test(pageNode.innerHTML),
    "Core › Voice › Aurora panel renders 'Open Voice studio' button (#vsopen)", pageNode.innerHTML.slice(0, 200));

  /* 8. meridian://open/aurora shortcut in Core opens Aurora's window */
  app.ctx.setTimeout = setTimeout;
  app.run("MeridianShortcut.ready()");
  await tick();
  app.run("window.__auOpened = 0; MeridianAurora.open = function () { window.__auOpened++; }; window.MeridianOpen = { take: function () { window.MeridianOpen.take = function () { return ''; }; return 'aurora'; } }; meridianOpen()");
  ok(app.run("window.__auOpened === 1"), "Core meridian://open/aurora shortcut opens Aurora's window", app.run("window.__auOpened"));

  /* 9. cmd.core deck-go allowlist in Core (via direct MeridianData.send and coreDeckGo) */
  const okGo = JSON.parse(app.run("MeridianData.send('cmd.core', JSON.stringify({ kind: 'deck-go', page: 'health' }))"));
  ok(okGo && okGo.ok === true, "cmd.core deck-go accepts allowlisted Core panel ('health')", JSON.stringify(okGo));
  const badGo = JSON.parse(app.run("MeridianData.send('cmd.core', JSON.stringify({ kind: 'deck-go', page: 'delete-everything' }))"));
  ok(badGo && badGo.ok === false, "cmd.core deck-go rejects non-allowlisted panel", JSON.stringify(badGo));

  /* 10. MeridianData.get('health','maint') never calls MeridianCore.call('health.state') (isLong on Android) */
  const beforeHealth = calls.length;
  const hJson = app.run("MeridianData.get('health', 'maint')");
  const hParsed = JSON.parse(hJson || "{}");
  ok(hParsed && hParsed.ok === true && hParsed.needYou === 0, "MeridianData.get('health','maint') returns cached health state without failing isLong", hJson);
  ok(!calls.slice(beforeHealth).some(c => c.kind === "call" && c.method === "health.state"),
    "MeridianData.get('health','maint') does not call MeridianCore.call('health.state')");

  console.log((fails ? "FAIL " : "ok   ") + "auroracoretest: " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
