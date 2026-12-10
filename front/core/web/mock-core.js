/* Sample MeridianCore, only when the page is opened with ?mock=1. The same two functions as the Java bridge. */
(function (W) {
  "use strict";
  if (!/[?&]mock=1(?:&|$)/.test(location.search)) return;
  var mode = "read";
  var seq = 0;
  function item(id, level, title, why, fix, auto, where) {
    return { id: id, level: level, title: title, why: why, fix: fix, auto: auto, where: where, triesToday: 0, autoNow: false };
  }
  var items = [
    item("ledger", 2, "Check the knowledge database and the Trust Ledger again before anything else is written", "The apps' writes wait until that check passes, so a damaged card cannot spread into the other apps on this phone.", "Check the knowledge database and the Trust Ledger again", true, null),
    item("search", 1, "Search by meaning is off", "The embedding server on this phone is not answering.", "Start it", false, null),
    item("theme", 2, "Theme was not published", "prm.theme has no envelope yet.", null, false, "Open Chat once so it publishes the theme.")
  ];
  items[0].last = { outcome: "FAIL", note: "still down" };
  var left = [];
  var last = {};
  var busy = {};
  function health() {
    var need = 0, look = 0;
    items.forEach(function (it) { if (it.level === 1) need++; else look++; });
    return {
      ok: need === 0, mode: mode, suspended: false,
      summary: need ? need + " thing" + (need === 1 ? "" : "s") + " need you." : "Nothing needs you.",
      needYou: need, worthALook: look, at: Date.now(),
      items: items, left: left, busy: busy, last: last,
      repairs: { days: 30, pass: 1, fail: 0 }
    };
  }
  function tree(name) { return { ok: true, name: name, at: Date.now(), note: "sample, from the mock" }; }
  var mockOld = [{ path: "/data/data/com.termux/files/home/.meridian/reranker-old.sh", what: "left by an older Meridian", bytes: 4 }];
  var TERMUX_LINE = "mkdir -p ~/.termux && echo \"allow-external-apps=true\" >> ~/.termux/termux.properties && termux-reload-settings";
  function qv(name) {
    var m = new RegExp("[?&]" + name + "=([^&]*)").exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
  }
  /** ?gate= picks one card. The words are SelfCheck.termuxStep's; the choice is not made here. */
  function mockGate(id) {
    if (id === "termux") return {
      id: "termux", title: "Termux is not installed.",
      words: "Termux and its add-ons must come from the same place.",
      link: "https://f-droid.org/packages/com.termux/", linkName: "Termux on F-Droid",
      link2: "https://github.com/termux/termux-app/releases", link2Name: "Termux on GitHub"
    };
    if (id === "termuxapi") return {
      id: "termuxapi", title: "Termux:API is not installed.",
      words: "Phone features need Termux:API, from the same place as Termux.",
      link: "https://f-droid.org/packages/com.termux.api/", linkName: "Termux:API on F-Droid",
      link2: "https://github.com/termux/termux-api/releases", link2Name: "Termux:API on GitHub"
    };
    if (id === "permission") return {
      id: "permission", title: "Core is not allowed to run commands in Termux.",
      words: "Android asks once: Run commands in Termux."
    };
    if (id === "external") return {
      id: "external", title: "Termux is not accepting commands from other apps.",
      words: "Copy this line into Termux and press Enter. Core sees it from the next job; you do not have to say it worked.",
      copy: TERMUX_LINE
    };
    return null;
  }
  function mockSetup() {
    var g = mockGate(qv("gate"));
    if (g) return { gate: g, ready: false };
    return {
      lines: [
        { id: "pkg:llama-cpp", state: "ok", words: "llama-cpp is installed (0.0.1)." },
        { id: "model:embedding", state: "missing", words: "Qwen3-Embedding-0.6B-Q8_0.gguf is not on the phone." },
        { id: "bin:8080", state: "ok", words: "The main build is installed." },
        { id: "bin:8082", state: "old", words: "The cpu build is out of date." },
        { id: "search:index", state: "partial", words: "The search index is half built (1 of 2 cards)." },
        { id: "search:up", state: "down", words: "Search does not answer." },
        { id: "termux:api", state: "ok", words: "Termux:API is installed." }
      ],
      old: mockOld.slice(),
      ready: qv("ready") === "1"
    };
  }
  function call(method, argsJson) {
    var a = {}; try { a = JSON.parse(argsJson || "{}") || {}; } catch (e) { a = {}; }
    var r;
    if (method === "health.state") r = health();
    else if (method === "health.leave") {
      items = items.filter(function (it) { if (it.id === a.id) { left.push(it); return false; } return true; });
      r = { ok: true };
    } else if (method === "health.mode") {
      if (a.mode !== "read" && a.mode !== "write") r = { ok: false, why: "mode" };
      else { mode = a.mode; r = { ok: true }; }
    } else if (method === "roster") r = {
      at: Date.now(), topo: "sample", core: { version: "4.0.0" },
      apps: {
        chat: { status: "in step", synced: true, why: "", seen: Date.now(), version: "4.0.0", mods: [], miss: [] },
        gaming: { status: "not seen", synced: false, why: "not installed in this mock", seen: 0, version: "", mods: [], miss: ["package"] },
        parallel: { status: "not seen", synced: false, why: "", seen: 0, version: "", mods: [], miss: [] },
        nullcloud: { status: "not seen", synced: false, why: "", seen: 0, version: "", mods: [], miss: [] }
      }
    };
    else if (method === "setup.state" || method === "setup.check") r = mockSetup();
    else if (method === "setup.permit") r = { ok: true };
    else if (method === "setup.removeOld") {
      mockOld = mockOld.filter(function (o) { return o.path !== a.path; });
      r = mockSetup();
      r.ok = true;
    }
    else if (method === "setup.answer") r = { ok: true, step: a.step || "", answer: a.answer || "" };
    else if (method === "care.last") r = tree("upkeep");
    else if (method === "learn.state") r = { cards: 0, last: null };
    else if (method === "survival") r = { state: "ok", reasons: [], checked: Date.now() };
    else if (method === "net.probe") r = { wifi: true, dns: "127.0.0.1", note: "mock probe" };
    else if (method === "core.info") r = { version: "4.0.0", code: 165, package: "com.meridian.core", upMs: 120000, memory: "NORMAL, 2310 of 11400 MB free (20.3%), Core 212 MB", battery: 312 };
    else r = { ok: false, why: "not connected" };
    return JSON.stringify(r);
  }
  function start(method, argsJson, cb) {
    var a = {}; try { a = JSON.parse(argsJson || "{}") || {}; } catch (e) { a = {}; }
    var id = a.id || method;
    busy[id] = { since: Date.now(), by: "mock", step: "running" };
    var n = ++seq;
    setTimeout(function () {
      delete busy[id];
      var r;
      if (method === "health.repair") {
        last[a.id] = { at: Date.now(), by: "mock", ok: true, outcome: "PASS", req: method, note: "sample repair" };
        r = { ok: true, outcome: "PASS", note: "sample repair" };
      } else if (method === "care.run") r = { ok: true, outcome: "PASS", note: "sample upkeep" };
      else if (method === "learn.run") r = { ok: true, outcome: "UNRESOLVED", why: "no cards in the mock" };
      else if (method === "setup.run") r = { ok: true, outcome: "PASS", note: "sample setup" };
      else r = { ok: false, why: "not connected" };
      if (typeof W[cb] === "function") W[cb](JSON.stringify(r));
    }, 350);
    return String(n);
  }
  W.MeridianCore = { call: call, start: start };
})(window);
