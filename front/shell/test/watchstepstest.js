/* "what is happening" is one sheet in every app (front/shell meridian-watch.js + front/steps meridian-steps.js, in a
   stand-in page): the Watch tab opens the work-steps sheet with the family's log at its foot; a run that ends is written
   to the log, a failed one as an error; a finished run can be removed; the tab is grey when idle, the accent while a run
   works, red after an error.   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..", "..", "..");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 30));

function el(tag) {
  const parts = {};
  const e = { tag, id: "", className: "", innerHTML: "", textContent: "", attrs: {}, children: [], style: {}, handlers: {},
    classList: { remove(c) { e.className = e.className.split(" ").filter((x) => x !== c).join(" "); }, add(c) { e.className += " " + c; }, toggle() { } },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; },
    addEventListener(t, f) { this.handlers[t] = f; },
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; },
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
    querySelector(sel) { return parts[sel] || (parts[sel] = el("part " + sel)); } };
  return e;
}
const body = el("body"), head = el("head");
const document = { body, head, readyState: "complete", documentElement: el("html"), createElement: el, addEventListener() { },
  getElementById(id) { return [...head.children, ...body.children].find((c) => c.id === id) || null; } };
const store = {};
const g = { console, document, setTimeout, clearTimeout, setInterval, clearInterval, Date, JSON, Math,
  localStorage: { getItem(k) { return k in store ? store[k] : (k === "meridian.steps.asked" ? "1" : null); }, setItem(k, v) { store[k] = String(v); } },
  escape, atob };
document.documentElement.getAttribute = (k) => (k === "data-family" ? "core" : null);
g.window = g; g.globalThis = g; g.requestAnimationFrame = (f) => setTimeout(f, 0);
vm.createContext(g);
for (const f of ["kernel/clock/web/meridian-clock.js", "kernel/page/web/meridian-page.js", "core/secrets/web/meridian-secrets.js",
  "front/shell/web/meridian-watch.js", "front/steps/web/meridian-steps.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), g, { filename: f });
const S = g.MeridianSteps, Wt = g.MeridianWatch;
const tab = () => body.children.find((c) => c.id === "mwatch-tab");
const sheet = () => body.children.find((c) => /mst-sheet/.test(c.className));

(async function () {
  await wait(20);
  ok(tab() && /\bidle\b/.test(tab().className), "nothing works: the tab is idle (grey), not a green light", tab() && tab().className);
  const watchCss = (document.getElementById("mwatch-css") || {}).textContent || "";
  ok(/#mwatch-tab:after\{[^}]*background:#6b7385/.test(watchCss) && !/#mwatch-tab:after\{[^}]*#3ddc84/.test(watchCss), "the idle colour is grey");

  const run = S.begin("Setup", "Set up Termux");
  await wait();
  ok(/\bwork\b/.test(tab().className), "a run works: the tab takes the accent", tab().className);

  tab().onclick();
  await wait();
  ok(!!sheet(), "the tab opens the work-steps sheet, not a panel of its own");
  ok(!body.children.some((c) => c.id === "mwatch-panel"), "the old Meridian now panel is gone");
  const bodyHtml = () => sheet().querySelector(".mst-body").innerHTML;
  ok(/class="mst-extra"/.test(bodyHtml()) && /<h4 class="mw-lh">Log<\/h4>/.test(bodyHtml()) && /Termux windows/.test(bodyHtml()), "the log and the Termux windows switch sit at the sheet's foot", bodyHtml());

  run.end(false, "No answer from Android's installer in 10 minutes.");
  await wait();
  const ev = Wt.events().find((e) => /Setup · Set up Termux: failed/.test(e.what));
  ok(ev && ev.level === "error" && /No answer from Android/.test(ev.what), "a failed run is written to the log as an error, with why", JSON.stringify(Wt.events()));
  ok(ev && ev.from === "core", "Core, which sets only data-family, is named Core in the log, not \"app\"", ev && ev.from);
  ok(/\berror\b/.test(tab().className), "after an error the tab is red", tab().className);
  ok(/data-mst-forget="run-/.test(bodyHtml()) && /<li class="error">/.test(bodyHtml()), "the ended run has Remove, and the log shows the failure", bodyHtml());

  /* Remove, as the sheet's own click handler sees the tap */
  const id = S.runs()[0].id;
  const btn = { getAttribute: (k) => (k === "data-mst-forget" ? id : null) };
  sheet().handlers.click({ target: { closest: (sel) => (sel === "[data-mst-forget]" ? btn : null) } });
  await wait();
  ok(S.runs().length === 0, "Remove takes the finished run off the sheet", S.runs().length);
  const live = S.begin("Fixer", "fix");
  ok(S.forget(live.id) === 0 && S.runs().length === 1, "a working run cannot be removed");
  live.end(true, "ok"); S.begin("Lab", "x").end(true, "ok");
  ok(S.forget() === 2 && S.runs().length === 0, "Remove all finished takes every ended run");

  /* the Termux windows switch at the sheet's foot still works */
  sheet().handlers.click({ target: { closest: (sel) => (sel === ".mst-extra" ? {} : sel === "[data-mwwin]" ? {} : null) } });
  ok(/"termwin":"off"/.test(store["m-prefs"] || ""), "the Termux windows switch in the sheet turns the windows off", store["m-prefs"]);
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();
