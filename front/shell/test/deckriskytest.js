/* Command Deck security blocks: GAP-1 (setField risky/secret guard), GAP-2 (press/takeGo/deck-go RISKY guard),
   GAP-3 (expanded EN/HR RISKY verbs, safe labels unblocked), GAP-6 (heardWatch noAsk when Aurora absent).
   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const K = require("../../../tools/check/testkit.js");
const root = path.join(__dirname, "..", "..", "..");
const deckSrc = fs.readFileSync(path.join(root, "front/shell/web/meridian-deck.js"), "utf8");

let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };

function makeEl(tag, attrs, text) {
  const listeners = {};
  const a = Object.assign({}, attrs || {});
  const el = {
    tagName: tag.toUpperCase(),
    id: a.id || "",
    type: a.type || (tag === "input" ? "text" : ""),
    name: a.name || "",
    placeholder: a.placeholder || "",
    value: a.value !== undefined ? String(a.value) : "",
    checked: !!a.checked,
    min: a.min !== undefined ? String(a.min) : "",
    max: a.max !== undefined ? String(a.max) : "",
    step: a.step !== undefined ? String(a.step) : "",
    disabled: !!a.disabled,
    hidden: !!a.hidden,
    offsetWidth: a.hidden ? 0 : 80,
    offsetHeight: a.hidden ? 0 : 24,
    offsetParent: a.hidden ? null : {},
    textContent: text || "",
    innerHTML: "",
    children: [],
    parentElement: null,
    style: {},
    className: a.class || "",
    classList: { add: function () {}, remove: function () {}, toggle: function () {}, contains: function () { return false; } },
    getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(a, k) ? String(a[k]) : (k === "id" && el.id ? el.id : null); },
    setAttribute: function (k, v) { a[k] = String(v); if (k === "id") el.id = String(v); },
    hasAttribute: function (k) { return Object.prototype.hasOwnProperty.call(a, k); },
    appendChild: function (c) { c.parentElement = el; el.children.push(c); return c; },
    insertBefore: function (c) { c.parentElement = el; el.children.unshift(c); return c; },
    remove: function () {},
    contains: function (other) { return other === el || el.children.some(function (c) { return c.contains && c.contains(other); }); },
    closest: function (sel) {
      let cur = el;
      while (cur) {
        if (matchesSel(cur, sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    matches: function (sel) { return matchesSel(el, sel); },
    querySelector: function (sel) { return el.children.find(function (c) { return matchesSel(c, sel); }) || (el._dyn ? makeEl("div") : null); },
    querySelectorAll: function () { return []; },
    getBoundingClientRect: function () { return el.hidden ? { width: 0, height: 0 } : { width: 80, height: 24 }; },
    scrollIntoView: function () {},
    addEventListener: function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    dispatchEvent: function (ev) { (listeners[ev.type] || []).forEach(function (fn) { fn(ev); }); return true; },
    click: function () {
      if (el.type === "checkbox") el.checked = !el.checked;
      el.dispatchEvent({ type: "click" });
    }
  };
  return el;
}

function matchesSel(el, sel) {
  if (!sel) return false;
  return sel.split(",").some(function (part) {
    part = part.trim();
    if (!part) return false;
    if (part.startsWith("#")) return el.id === part.slice(1);
    if (part.startsWith(".")) return (" " + el.className + " ").includes(" " + part.slice(1) + " ");
    if (part === "input[type=checkbox]") return el.tagName === "INPUT" && el.type === "checkbox";
    if (part.startsWith("[") && part.endsWith("]")) {
      const inner = part.slice(1, -1);
      const eq = inner.indexOf("=");
      if (eq < 0) return el.hasAttribute(inner);
      const k = inner.slice(0, eq), v = inner.slice(eq + 1).replace(/^["']|["']$/g, "");
      return el.getAttribute(k) === v;
    }
    const tagAttr = part.match(/^([a-z0-9]+)\[([a-z0-9_-]+)\]$/i);
    if (tagAttr) return el.tagName === tagAttr[1].toUpperCase() && el.hasAttribute(tagAttr[2]);
    return el.tagName === part.toUpperCase();
  });
}

function makeDeckEnv(elements, appId) {
  const allEls = elements.slice();
  const rootEl = makeEl("html");
  const headEl = makeEl("head");
  const bodyEl = makeEl("body");
  rootEl.appendChild(headEl);
  rootEl.appendChild(bodyEl);
  allEls.forEach(function (e) { bodyEl.appendChild(e); });

  const timers = [];
  const docListeners = {};
  const document = {
    readyState: "complete",
    hidden: false,
    documentElement: rootEl,
    head: headEl,
    body: bodyEl,
    hasFocus: function () { return true; },
    createElement: function (tag) { const e = makeEl(tag); e._dyn = true; return e; },
    getElementById: function (id) { return allEls.find(function (e) { return e.id === id; }) || null; },
    querySelector: function (sel) {
      const lf = sel.match(/^label\[for="([^"]+)"\]$/);
      if (lf) return allEls.find(function (e) { return e.tagName === "LABEL" && e.getAttribute("for") === lf[1]; }) || null;
      return allEls.find(function (e) { return matchesSel(e, sel); }) || null;
    },
    querySelectorAll: function (sel) {
      return allEls.filter(function (e) { return matchesSel(e, sel); });
    },
    addEventListener: function (ev, fn) { (docListeners[ev] = docListeners[ev] || []).push(fn); },
    removeEventListener: function () {},
    dispatchEvent: function (ev) { (docListeners[ev.type] || []).forEach(function (fn) { fn(ev); }); return true; },
    getSelection: function () { return { toString: function () { return ""; } }; }
  };

  const sent = [];
  const inbox = {};
  const busSubs = {};
  const clocks = {};
  const dataStore = {};
  const ls = {};

  const ctx = {
    MERIDIAN_APP: appId || "parallel",
    document,
    navigator: { vibrate: function () {} },
    localStorage: {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(ls, k) ? ls[k] : null; },
      setItem: function (k, v) { ls[k] = String(v); },
      removeItem: function (k) { delete ls[k]; }
    },
    location: { href: "https://meridian.local/" },
    innerWidth: 400, innerHeight: 800,
    addEventListener: function () {}, removeEventListener: function () {},
    MutationObserver: function () { this.observe = function () {}; this.disconnect = function () {}; },
    Event: function (type, opt) { this.type = type; this.bubbles = !!(opt && opt.bubbles); },
    CustomEvent: function (type, opt) { this.type = type; this.detail = opt && opt.detail; },
    matchMedia: function () { return { matches: false }; },
    getComputedStyle: function () { return { display: "block", visibility: "visible" }; },
    requestAnimationFrame: function (fn) { fn(); return 1; },
    requestIdleCallback: function (fn) { fn(); return 1; },
    setTimeout: function (fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: function () {},
    setInterval: function () { return 1; },
    clearInterval: function () {},
    MeridianBus: {
      send: function (port, data) { sent.push({ port, data }); return { ok: true }; },
      inbox: function (port) { return (inbox[port] || []).slice(); },
      take: function (port, key) { inbox[port] = (inbox[port] || []).filter(function (e) { return e.key !== key; }); },
      subscribe: function (port, fn) { (busSubs[port] = busSubs[port] || []).push(fn); }
    },
    MeridianClock: {
      every: function (sec, fn, opt) { if (opt && opt.name) clocks[opt.name] = fn; }
    },
    MeridianData: {
      get: function (ns, k) { return dataStore[ns + ":" + k] || ""; },
      set: function (ns, k, v) { dataStore[ns + ":" + k] = String(v); },
      list: function () { return "{}"; }
    },
    MeridianPhone: { openApp: function () {} },
    console
  };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(K.page, ctx);
  vm.runInContext(deckSrc, ctx);
  timers.splice(0).forEach(function (t) { if (!t.ms) t.fn(); });
  return { ctx, sent, inbox, busSubs, clocks, dataStore, timers };
}

/* --- GAP-1: setField blocks password, secret/token/key, and RISKY-labeled inputs; safe inputs still work --- */
{
  const pw = makeEl("input", { id: "pw", type: "password", value: "orig-pw" });
  const ak = makeEl("input", { id: "ak", type: "text", placeholder: "API key", name: "api_key", value: "orig-key" });
  const tk = makeEl("input", { id: "tk", type: "text", name: "github_token", value: "orig-tok" });
  const del = makeEl("input", { id: "del", type: "checkbox" });
  const temp = makeEl("input", { id: "temp", type: "number", min: "0", max: "2", step: "0.1", value: "0.7" });
  const els = [
    makeEl("label", { for: "pw" }, "Password"), pw,
    makeEl("label", { for: "ak" }, "Provider"), ak,
    makeEl("label", { for: "tk" }, "GitHub"), tk,
    makeEl("label", { for: "del" }, "Delete old backups"), del,
    makeEl("label", { for: "temp" }, "Temperature"), temp
  ];
  const env = makeDeckEnv(els, "chat");
  const Deck = env.ctx.MeridianDeck;

  let pwChanged = false;
  pw.addEventListener("input", function () { pwChanged = true; });
  const rPw = Deck.command("set password to hunter2", { noAsk: true });
  ok(rPw && rPw.done === false && pw.value === "orig-pw" && !pwChanged,
    "GAP-1: setField refuses type=password input", JSON.stringify(rPw) + " val=" + pw.value);

  const rKey = Deck.command("set provider to sk-live-123", { noAsk: true });
  ok(rKey && rKey.done === false && ak.value === "orig-key",
    "GAP-1: setField refuses API key input (placeholder/name)", JSON.stringify(rKey) + " val=" + ak.value);

  const rTok = Deck.command("set github to ghp_123", { noAsk: true });
  ok(rTok && rTok.done === false && tk.value === "orig-tok",
    "GAP-1: setField refuses token input (name)", JSON.stringify(rTok) + " val=" + tk.value);

  const rDel = Deck.command("set delete old backups to on", { noAsk: true });
  ok(rDel && rDel.done === false && del.checked === false,
    "GAP-1: setField refuses RISKY-labeled checkbox", JSON.stringify(rDel) + " checked=" + del.checked);

  const rSafe = Deck.command("set temperature to 1.2", { noAsk: true });
  ok(rSafe && rSafe.done === true && String(temp.value) === "1.2",
    "GAP-1 regression: safe numeric field still updates", JSON.stringify(rSafe) + " val=" + temp.value);
}

/* --- GAP-2: cross-app deck-go and takeGo/press never click RISKY controls; safe pages still work --- */
{
  const bDel = makeEl("button", { id: "b-del" }, "Delete all chats");
  const bSet = makeEl("button", { id: "b-set" }, "Settings");
  let delClicked = false, setClicked = false;
  bDel.addEventListener("click", function () { delClicked = true; });
  bSet.addEventListener("click", function () { setClicked = true; });

  const env = makeDeckEnv([bDel, bSet], "chat");
  const Deck = env.ctx.MeridianDeck;

  const rCross = Deck.command("open parallel delete all files", { noAsk: true });
  const sentRisky = env.sent.filter(function (s) { return s.port === "cmd.parallel" && s.data && s.data.kind === "deck-go"; });
  ok(rCross && rCross.done === false && sentRisky.length === 0,
    "GAP-2: cross-app 'open <app> <risky>' blocks and sends no deck-go", JSON.stringify(rCross) + " sent=" + JSON.stringify(sentRisky));

  const rGo = Deck.go("chat", "Delete all chats");
  ok(!rGo && !delClicked, "GAP-2: Deck.go refuses RISKY label on same app");

  env.timers.length = 0;
  env.inbox["cmd.chat"] = [{ key: "k1", data: { kind: "deck-go", page: "Delete all chats" } }];
  (env.busSubs["cmd.chat"] || []).forEach(function (fn) { fn(); });
  env.timers.forEach(function (t) { if (t.ms === 500) t.fn(); });
  ok(!delClicked, "GAP-2: takeGo never clicks RISKY button from cmd.<app> deck-go");

  env.timers.length = 0;
  env.inbox["cmd.chat"] = [{ key: "k2", data: { kind: "deck-go", page: "Settings" } }];
  (env.busSubs["cmd.chat"] || []).forEach(function (fn) { fn(); });
  env.timers.forEach(function (t) { if (t.ms === 500) t.fn(); });
  ok(setClicked, "GAP-2 regression: safe deck-go still clicks Settings");
}

/* --- GAP-3: expanded RISKY regex (EN + HR) blocks mutating verbs; safe navigation labels unblocked --- */
{
  const riskyLabels = [
    "Start server", "Execute script", "Install update", "Download model", "Upload logs",
    "Save config", "Apply patch", "Confirm action", "Submit form", "Clear cache",
    "Reboot device", "Stop engine", "Overwrite file", "Share link",
    "Pokreni servis", "Instaliraj paket", "Preuzmi model", "Spremi postavke",
    "Primijeni promjene", "Potvrdi radnju", "Očisti predmemoriju", "Ponovno pokreni",
    "Zaustavi motor", "Prepiši datoteku", "Podijeli podatke", "Ukloni ključ", "Resetiraj sustav"
  ];
  const safeLabels = ["Open", "Show", "Status", "Help", "Tour", "Close", "Settings", "Models", "Home"];
  let anyRiskyClicked = false;
  const btns = riskyLabels.concat(safeLabels).map(function (l, i) {
    const b = makeEl("button", { id: "btn" + i }, l);
    if (i < riskyLabels.length) b.addEventListener("click", function () { anyRiskyClicked = true; });
    return b;
  });
  const env = makeDeckEnv(btns, "parallel");
  const Deck = env.ctx.MeridianDeck;

  const discovered = Deck.discover().map(function (x) { return x.label; });
  const leakedRisky = riskyLabels.filter(function (l) { return discovered.includes(l); });
  ok(leakedRisky.length === 0, "GAP-3: discover() excludes all EN+HR RISKY verbs", "leaked: " + leakedRisky.join(", "));

  const missingSafe = safeLabels.filter(function (l) { return !discovered.includes(l); });
  ok(missingSafe.length === 0, "GAP-3: discover() keeps safe navigation/read labels", "missing: " + missingSafe.join(", "));

  const unblocked = [];
  for (const l of riskyLabels) {
    const r = Deck.command("press " + l, { noAsk: true });
    if (!r || r.what !== "risky" || r.done !== false) unblocked.push(l + ":" + JSON.stringify(r));
  }
  ok(unblocked.length === 0 && !anyRiskyClicked,
    "GAP-3: command('press <label>') blocks every EN+HR RISKY verb", unblocked.slice(0, 5).join("; "));
}

/* --- GAP-6: heardWatch passes { noAsk: true } when MeridianAurora is absent --- */
{
  const env = makeDeckEnv([makeEl("button", { id: "b1" }, "Home")], "parallel");
  env.dataStore["auralis:state"] = JSON.stringify({ on: true });
  env.dataStore["auralis:heard"] = JSON.stringify({ id: 1, final: false, addressed: true, text: "hello", at: Date.now() });
  env.clocks["deck.heard"]();
  env.dataStore["auralis:heard"] = JSON.stringify({ id: 2, final: true, addressed: true, text: "tell me a joke about trains", at: Date.now() });
  env.clocks["deck.heard"]();
  const asks = env.sent.filter(function (s) { return s.port === "cmd.chat" && s.data && s.data.kind === "ask"; });
  ok(asks.length === 0, "GAP-6: heardWatch does not auto-send unrecognized transcript to Chat via askInbox", JSON.stringify(asks));
}

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
