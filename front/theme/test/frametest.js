/* The family frame (front/theme meridian-frame.js + .css): each app gets its own frame, Core none; the suite theme's
   frame "classic" turns it off and back; the lights stop when the app's motion setting says so; a redrawn window gets
   its light, brackets and tag back; and the CSS outweighs the glass layer while taking the suite theme's colours and radius.
   node front/theme/test/frametest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };

/* a small DOM: html (attributes, classes), body > header and one .win with its .wintop */
function el(tag, cls) {
  const e = { tagName: tag, className: cls || "", children: [], parentNode: null, attrs: {}, style: {}, textContent: "",
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null }, hasAttribute(k) { return k in this.attrs; }, removeAttribute(k) { delete this.attrs[k]; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }, removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; },
    classList: null };
  const set = new Set(); e.classList = { toggle(c, on) { if (on) set.add(c); else set.delete(c); }, contains(c) { return set.has(c); } };
  return e;
}
function all(root) { const out = []; (function w(n) { n.children.forEach((c) => { out.push(c); w(c); }); })(root); return out; }
function has(e, cls) { return (" " + e.className + " ").indexOf(" " + cls + " ") >= 0; }
function page(family, theme, motion) {
  const html = el("html"), body = el("body"), header = el("header"), win = el("section", "win"), top = el("div", "wintop");
  html.setAttribute("data-family", family); if (motion) html.setAttribute("data-motion", motion);
  html.appendChild(body); body.appendChild(header); body.appendChild(win); win.appendChild(top);
  const q = (sel) => {
    if (sel === ".win") return all(body).filter((e) => has(e, "win"));
    if (sel === ".mf-chase,.mf-corner,.mf-tag,.mf-run") return all(body).filter((e) => ["mf-chase", "mf-corner", "mf-tag", "mf-run"].some((c) => has(e, c)));
    return [];
  };
  const scoped = (e) => { e.querySelector = (sel) => {
    const m = /^:scope > \.([\w-]+)$/.exec(sel); if (m) return e.children.filter((c) => has(c, m[1]))[0] || null;
    if (sel === ".mf-tag") return all(e).filter((c) => has(c, "mf-tag"))[0] || null;
    return null; }; return e; };
  [header, win, top].forEach(scoped);
  const listeners = {};
  const document = { documentElement: html, body, readyState: "complete", createElement: (t) => scoped(el(t)), querySelectorAll: q,
    querySelector: (sel) => sel === "body > header, #app > header.x-top" ? header : null, addEventListener() { } };
  const c = { document, MeridianTheme: { current: () => theme.t }, matchMedia: () => ({ matches: false }), getComputedStyle: () => ({ position: "sticky" }),
    addEventListener(t, f) { listeners[t] = f; }, setTimeout, console };
  c.window = c; vm.createContext(c);
  vm.runInContext(fs.readFileSync(K.web("meridian-frame.js"), "utf8"), c, { filename: "meridian-frame.js" });
  return { c, html, win, top, header, fire: (t) => listeners[t] && listeners[t]() };
}

const want = { chat: "console", gaming: "hud", parallel: "workbench", nullcloud: "vault" };
for (const app of Object.keys(want)) {
  const p = page(app, { t: null });
  ok(p.html.getAttribute("data-mframe") === want[app] && p.c.MeridianFrame.on(), app + ": its own frame (" + want[app] + ")");
}
const core = page("core", { t: null });
ok(core.html.getAttribute("data-mframe") === null && core.win.children.length === 1, "Core keeps its own UEFI page: no frame");

const theme = { t: null }, g = page("gaming", theme);
const tag = g.top.children.filter((e) => has(e, "mf-tag"))[0];
ok(g.win.children.some((e) => has(e, "mf-chase")) && g.win.children.filter((e) => has(e, "mf-corner")).length === 2 && tag && tag.textContent === "HUD" && g.header.children.some((e) => has(e, "mf-run")),
  "the window gets its light, two corner brackets and its tag; the header its running light");
theme.t = { name: "X", frame: "classic" }; g.fire("meridian-theme");
ok(g.html.getAttribute("data-mframe") === null && !g.win.children.some((e) => has(e, "mf-chase")) && !g.header.children.some((e) => has(e, "mf-run")), "the suite theme's frame \"classic\" takes it off, and every piece it added");
theme.t = { name: "X", frame: "uefi" }; g.fire("meridian-theme");
ok(g.html.getAttribute("data-mframe") === "hud" && g.win.children.filter((e) => has(e, "mf-chase")).length === 1, "and \"uefi\" puts it back, once");
ok(!g.html.classList.contains("mf-still"), "the lights move by default");
const still = page("parallel", { t: null }, "reduce");
ok(!still.html.classList.contains("mf-still"), "Motion Off stops tilt and moving grounds, not the one light: it is the same in every app");

/* the theme keeps the frame choice; only known values */
const a = K.app("chat");
a.run(`MeridianTheme.apply({ name: "F", frame: "classic" }, false); F1 = MeridianTheme.current().frame; MeridianTheme.apply({ name: "F", frame: "neon" }, false); F2 = MeridianTheme.current().frame;`);
ok(a.run("F1") === "classic" && a.run("String(F2)") === "undefined", "the suite theme carries frame uefi or classic and nothing else");

const css = fs.readFileSync(K.web("meridian-frame.css"), "utf8");
const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").match(/[^{}]+\{[^{}]*\}/g) || [];
const el2 = rules.filter((r) => /:root body/.test(r.split("{")[0]) && !/mf-still/.test(r.split("{")[0]));
ok(el2.length > 20 && el2.every((r) => /\[data-mframe[^\]]*\]\[data-mframe\]\[data-mframe\]:root body/.test(r.split("{")[0])), "every frame rule carries three attributes: more than the glass layer's html.mfx-q:root body");
ok(el2.every((r) => r.split("{")[1].split(";").filter((d) => d.trim() && d.trim() !== "}").every((d) => /!important/.test(d) || (/^\s*opacity: 0$/.test(d) && /animation: ml-/.test(r)))), "and every declaration is !important, as the glass layer's are, but a moving light's own opacity: there it would beat the animation");
ok(!/\.mth/.test(css.replace(/\/\*[\s\S]*?\*\//g, "")) && ["--th-accent", "--th-accent2", "--th-bg", "--th-muted", "--th-r"].every((v) => css.indexOf("var(" + v) >= 0), "the suite theme reaches the frame through its variables (accent, second accent, background, muted text, radius) and its own rules stay untouched");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
