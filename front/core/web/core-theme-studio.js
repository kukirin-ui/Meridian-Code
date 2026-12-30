/* CORE_THEME_STUDIO  core-theme-studio.js: the Theme tab's editors on Core's page (the old Core's Theme Studio, carried
   over into the UEFI frame). One theme for the whole suite: a look as the start, then any part changed on its own:
   colours (or all of them from one colour), effects, shape, type, icons, background, changes for one app only, credits,
   and the theme as text to copy or paste. Contrast is checked as you go (WCAG AA) with a one-tap fix.
   The draft is the page's: core-page.js stages it for Save & Exit (MeridianTheme.publish). Nothing here is applied to Core's
   own screen: a preview card and the background canvas show the theme instead.
     CoreThemeStudio.TABS                       [[id, label]]
     CoreThemeStudio.render(st)                 html; st = { draft, tab, app, seedMode, msg }
     CoreThemeStudio.click(b, st) -> bool       a button inside the studio; true when the draft changed
     CoreThemeStudio.input(e, st) -> bool       a range or colour input; true when the draft changed
     CoreThemeStudio.paint(root, st)            draws the background preview canvas, when there is one */
(function (W) {
  "use strict";
  if (W.CoreThemeStudio) return;
  var T = function () { return W.MeridianTheme || null; };
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function hexOk(x) { return /^#[0-9a-f]{6}$/i.test(x || ""); }
  var TABS = [["looks", "Looks"], ["colors", "Colours"], ["fx", "Effects"], ["shape", "Shape"], ["type", "Type"], ["icons", "Icons"], ["bg", "Background"], ["apps", "Per app"], ["credits", "Credits"], ["share", "Share"]];
  var KIND_TEXT = { meridian: "Meridian (each app's scene)", aurora: "Aurora", nebula: "Nebula", mesh: "Mesh", waves: "Waves", grid: "Grid horizon", stars: "Star layers", gradient: "Gradient", solid: "Solid colour" };
  /* Meridian's own colours (its scene's accents on black): the starting palette when the default is changed part by part */
  var MERIDIAN_COLORS = { bg: "#000000", surface: "#120a1f", text: "#eef1f8", muted: "#9aa3b2", accent: "#48d8ff", accent2: "#b45cff", ok: "#34d399", warn: "#fbbf24", bad: "#fb7185" };
  var ICONS6 = ["home", "hardware", "battery", "security", "tools", "library"];

  function looks() {
    var L = W.MERIDIAN_LOOKS || { own: [], scene: [] }, out = [];
    (L.own || []).forEach(function (t) { out.push({ g: "Meridian's own", t: t }); });
    (L.scene || []).forEach(function (t) { out.push({ g: "Meridian's scene, with effects", t: t }); });
    (W.MERIDIAN_THEME_PRESETS || []).forEach(function (t) { out.push({ g: "Open-project palettes", t: t }); });
    return out;
  }
  function target(st) {   /* where a change goes: the suite's theme, or one app's changes on top */
    var d = st.draft;
    if (st.tab !== "apps") return d;
    d.apps = d.apps || {}; d.apps[st.app] = d.apps[st.app] || {}; return d.apps[st.app];
  }
  function get(st, path) { var o = st.tab === "apps" ? ((st.draft.apps || {})[st.app] || {}) : st.draft; path.split(".").forEach(function (k) { o = o == null ? undefined : o[k]; }); return o; }
  function set(st, path, v) {
    var d0 = st.draft;
    if (d0.meridian) { delete d0.meridian; d0.name = "Meridian (changed)"; d0.mode = "dark"; d0.colors = JSON.parse(JSON.stringify(MERIDIAN_COLORS)); d0.bg = { kind: "meridian" }; }
    var o = target(st), ks = path.split(".");
    for (var i = 0; i < ks.length - 1; i++) { o[ks[i]] = o[ks[i]] || {}; o = o[ks[i]]; }
    if (v === "" || v == null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = v;
    if (path === "colors.bg" && v) ownGround(o);
    var d = st.draft;
    if (d.credit && path.indexOf("colors.") === 0 && !/ \(changed\)$/.test(d.name || "")) d.name = (d.name || "Custom") + " (changed)";
  }

  /* a background colour chosen here is seen: Meridian's picture steps aside for it (Background brings it back) */
  function ownGround(o) { if (!o.bg || !o.bg.kind || o.bg.kind === "meridian") o.bg = { kind: "solid" }; }

  /* ---------------------------------------------------------------- the parts */
  function seg(st, path, opts, def) {
    var v = get(st, path); if (v === undefined && def !== undefined) v = def;
    return '<div class="tw-seg">' + opts.map(function (o) { return '<button type="button" data-ts-set="' + path + '" data-ts-v="' + esc(JSON.stringify(o[0])) + '" class="' + (JSON.stringify(v) === JSON.stringify(o[0]) ? "on" : "") + '">' + esc(o[1]) + "</button>"; }).join("") + "</div>";
  }
  function rng(st, path, a, b, step, def, unit) {
    var v = get(st, path); v = v == null ? def : v;
    return '<div class="u-rng"><input type="range" min="' + a + '" max="' + b + '" step="' + step + '" value="' + v + '" data-ts-rng="' + path + '" aria-label="' + esc(path) + '"><b>' + v + (unit || "") + "</b></div>";
  }
  function col(st, path, label, fb) {
    var v = get(st, path), f = fb ? (get(st, fb) || (st.draft.colors || {})[fb.split(".")[1]]) : null;
    return '<label class="u-col"><input type="color" value="' + esc(v || f || "#000000") + '" data-ts-col="' + path + '"><span>' + esc(label) + "</span><code>" + esc(v || (f ? "follows" : "—")) + "</code>"
      + (v ? '<button type="button" class="tw-b" data-ts-clear="' + path + '">Clear</button>' : "") + "</label>";
  }
  function title(t) { return '<div class="tw-t"><b>' + esc(t) + "</b></div>"; }
  function note(t) { return '<div class="u-note">' + esc(t) + "</div>"; }

  function contrastHtml(st) {
    var d = st.draft, M = T();
    if (d.meridian) return '<div class="u-cap">✓ Meridian: checked by design.</div>';
    if (!M) return "";
    var r = M.readable(d) || [], c = d.colors || {};
    var line = hexOk(c.text) && hexOk(c.bg) ? "text " + M.contrast(c.text, c.bg).toFixed(1) + ":1" : "";
    if (!r.length) return '<div class="u-cap">✓ Readable' + (line ? ", " + line : "") + " (WCAG AA).</div>";
    return r.map(function (x) { return '<div class="u-lim">✕ ' + esc(x.part) + " " + x.ratio.toFixed(1) + ":1, needs " + x.need + ':1 <button type="button" class="tw-b" data-ts-fix="' + esc(x.part) + '" data-ts-to="' + esc(x.fix) + '">Fix</button></div>'; }).join("");
  }
  /* a small app screen in the draft's colours and shape: Core's own screen keeps its UEFI look */
  function previewCard(st) {
    var d = st.draft, c = d.meridian ? MERIDIAN_COLORS : Object.assign({}, MERIDIAN_COLORS, d.colors || {});
    var r = d.shape && d.shape.radius != null ? d.shape.radius : 14, bt = d.shape && d.shape.buttons || "rounded";
    var br = bt === "pill" ? 999 : bt === "sharp" ? 0 : bt === "cut" ? 2 : Math.max(6, r / 2);
    var font = { system: "system-ui,sans-serif", condensed: "'Roboto Condensed','Arial Narrow',sans-serif", serif: "Georgia,serif", mono: "ui-monospace,monospace" }[(d.type && d.type.family) || "system"];
    var w = (d.type && d.type.weight) || 700;
    return '<div class="u-prev" style="background:' + esc(c.bg || "#000") + ";color:" + esc(c.text || "#fff") + ";font-family:" + font + '">'
      + '<div style="background:' + esc(c.surface || "#111") + ";border-radius:" + r + "px;padding:10px;border:" + ((d.shape && d.shape.border) || 0) + "px solid " + esc(c.muted || "#666") + '">'
      + '<div style="font-weight:' + w + ';font-size:14px">' + esc(d.meridian ? "Meridian" : d.name || "Custom") + '</div><div style="color:' + esc(c.muted || "#999") + ';font-size:12px;margin:3px 0 8px">How an app looks with this theme.</div>'
      + '<span style="display:inline-block;padding:6px 12px;border-radius:' + br + "px;background:" + esc(c.accent || "#48d8ff") + ";color:" + esc((T() && c.accent ? T().ink(c.accent) : "#000")) + ';font-size:12px;font-weight:600">Primary</span> '
      + '<span style="display:inline-block;padding:6px 12px;border-radius:' + br + "px;border:1px solid " + esc(c.accent2 || "#b45cff") + ";color:" + esc(c.accent2 || "#b45cff") + ';font-size:12px">Second</span>'
      + '<div style="margin-top:8px;font-size:11px"><span style="color:' + esc(c.ok || "#3d9") + '">● good</span>  <span style="color:' + esc(c.warn || "#fb2") + '">● warning</span>  <span style="color:' + esc(c.bad || "#f57") + '">● problem</span></div>'
      + "</div></div>";
  }
  function iconRow(st, pack) {
    var P = pack && pack !== "meridian" && W.MERIDIAN_ICONS ? W.MERIDIAN_ICONS[pack] : null;
    if (!P) return note("Meridian's own icons.");
    return '<div class="u-icons">' + ICONS6.map(function (n) { return '<svg viewBox="' + P.viewBox + '" style="' + (P.mode === "fill" ? "fill:currentColor;stroke:none" : "fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:" + (get(st, "icons.stroke") || 2)) + '">' + P.icons[n] + "</svg>"; }).join("") + "</div>";
  }

  function body(st) {
    var d = st.draft, h = "";
    switch (st.tab) {
      case "looks": {
        var g = "", inner = "", all = looks();
        all.forEach(function (x, i) {
          if (x.g !== g) { if (inner) h += title(g) + '<div class="u-menu">' + inner + "</div>"; g = x.g; inner = ""; }
          var t = x.t, c = t.colors || {}, sw = t.meridian || !t.colors ? ["#48d8ff", "#b45cff", "#6d28d9", "#000000"] : [c.bg, c.accent, c.accent2, c.text];
          var cr = c.text && c.bg && T() ? T().contrast(c.text, c.bg) : 0, on = (d.meridian ? "Meridian" : d.name) === t.name;
          var meta = t.meridian ? "default · each app's gyro scene" : t.credit ? t.credit.project + " · " + String(t.credit.licence).split(" ")[0] : t.fx && !t.colors ? "Meridian's scene" : (t.mode || "");
          inner += '<button type="button" data-look="' + i + '"' + (on ? ' aria-current="true"' : "") + "><b>" + (on ? "● " : "") + esc(t.name) + "</b><span>"
            + sw.map(function (x2) { return '<i class="u-sw" style="background:' + esc(x2 || "#222") + '"></i>'; }).join("") + "&ensp;" + esc(meta) + (cr ? " · " + (cr >= 4.5 ? "AA" : "low contrast") : "") + "</span></button>";
        });
        if (inner) h += title(g) + '<div class="u-menu">' + inner + "</div>";
        h += note("Every look is a start: every part of it can be changed in the other tabs.");
        break;
      }
      case "colors":
        h += title("From one colour") + '<div class="u-field"><input type="color" data-ts-seedcol="1" value="' + esc(d.seed || (d.colors && d.colors.accent) || "#48d8ff") + '" aria-label="The one colour" style="max-width:56px;padding:0;height:36px">'
          + '<div class="tw-seg">' + [["dark", "Dark"], ["light", "Light"]].map(function (o) { return '<button type="button" data-ts-seedmode="' + o[0] + '" class="' + (st.seedMode === o[0] ? "on" : "") + '">' + o[1] + "</button>"; }).join("") + "</div>"
          + '<button type="button" class="tw-b pri" data-ts="seed">Make the palette</button><button type="button" class="tw-b" data-ts="wallpaper">From my wallpaper</button></div>'
          + note("Background, surface, text, both accents and the three states, in that colour's hue, checked for contrast. Then change any of them below. From my wallpaper takes the colour Android 12+ picked from your wallpaper; Meridian's own theme stays the default.");
        h += title("Colours") + [["colors.bg", "Background"], ["colors.surface", "Surface"], ["colors.text", "Text"], ["colors.muted", "Muted text"], ["colors.accent", "Accent"], ["colors.accent2", "Second accent"], ["colors.ok", "Good"], ["colors.warn", "Warning"], ["colors.bad", "Problem"]].map(function (c) { return col(st, c[0], c[1]); }).join("");
        h += title("Mode") + seg(st, "mode", [["dark", "Dark"], ["light", "Light"]]);
        break;
      case "fx":
        h += title("Lens glass") + rng(st, "fx.glass", 0, 1, 0.05, 0, "") + note("Cards and the tab bar bend what lies behind them at their edges, like a lens.");
        h += title("Tilt") + rng(st, "fx.tilt", 0, 1, 0.05, 0, "") + note("Cards lean with the phone (gyroscope) and toward the finger that presses them.");
        h += title("Depth") + rng(st, "fx.depth", 0, 1, 0.05, 0, "") + note("Cards and the tab bar float above the page and move against it as the phone tilts.");
        h += title("Shadows") + rng(st, "fx.shadow", 0, 1, 0.05, 0, "") + note("One light for the whole page: shadows fall away from it and slide as the phone tilts.");
        h += title("Light") + seg(st, "fx.glow", [["on", "On"], ["off", "Off"]], "on")
          + note(get(st, "fx.glow") === "off" ? "No moving light anywhere." : "One light travels along the lines and round the boxes, in step in every app.");
        break;
      case "shape":
        h += title("Corner radius") + rng(st, "shape.radius", 0, 32, 1, 18, " px");
        h += title("Buttons") + seg(st, "shape.buttons", [["pill", "Pill"], ["rounded", "Rounded"], ["sharp", "Sharp"], ["cut", "Cut corners"]]);
        h += title("Cards") + seg(st, "shape.cards", [["glass", "Glass"], ["solid", "Solid"], ["outline", "Outline"]]);
        h += title("Border") + rng(st, "shape.border", 0, 3, 0.5, 0, " px");
        h += title("Glass blur") + rng(st, "glass.blur", 0, 40, 1, 20, " px") + title("Glass strength") + rng(st, "glass.alpha", 0, 1, 0.05, 0.55, "");
        h += title("Spacing") + seg(st, "space", [["compact", "Compact"], ["regular", "Regular"], ["roomy", "Roomy"]]);
        h += title("Window frame") + seg(st, "frame", [["uefi", "UEFI (each app its own)"], ["classic", "Classic"]], "uefi") + note("UEFI: Chat a console, Gaming a HUD, Parallel a workbench, NullCloud a vault, all in Core's thin lines. Classic: the apps' earlier look.");
        break;
      case "type":
        h += title("Typeface") + seg(st, "type.family", [["system", "System"], ["condensed", "Condensed"], ["serif", "Serif"], ["mono", "Mono"]]);
        h += title("Headings") + seg(st, "type.weight", [[500, "Medium"], [600, "Semibold"], [700, "Bold"], [800, "Heavy"]]);
        h += note("Typefaces are the phone's own: nothing is downloaded.");
        break;
      case "icons":
        h += title("Icon set") + seg(st, "icons.pack", [["meridian", "Meridian"], ["lucide", "Lucide"], ["tabler", "Tabler"], ["phosphor", "Phosphor"]]) + iconRow(st, get(st, "icons.pack"));
        h += title("Line weight") + rng(st, "icons.stroke", 1, 3, 0.25, 2, "");
        h += title("Duotone navigation") + seg(st, "icons.duo", [[true, "On"], [false, "Off"]]);
        break;
      case "bg": {
        var k = get(st, "bg.kind") || "meridian";
        h += title("Background") + '<div class="tw-seg u-wrap">' + ["meridian", "aurora", "nebula", "mesh", "waves", "grid", "stars", "gradient", "solid"].map(function (x) { return '<button type="button" data-ts-set="bg.kind" data-ts-v="' + esc(JSON.stringify(x)) + '" class="' + (k === x ? "on" : "") + '">' + esc(KIND_TEXT[x]) + "</button>"; }).join("") + "</div>";
        if (k !== "meridian" && k !== "solid") {
          h += '<canvas class="u-bgprev" data-ts-prev="1"></canvas>';
          h += col(st, "bg.c1", "Colour 1", "colors.accent") + col(st, "bg.c2", "Colour 2", "colors.accent2") + col(st, "bg.c3", "Colour 3", "colors.muted");
          h += title("Intensity") + rng(st, "bg.intensity", 0, 1, 0.05, 0.8, "") + title("Speed") + rng(st, "bg.speed", 0, 2, 0.05, 1, "×") + title("Gyroscope") + rng(st, "bg.gyro", 0, 1, 0.05, 1, "");
          h += title("Film grain") + seg(st, "bg.grain", [[true, "On"], [false, "Off"]]);
          h += note("30 frames a second (60 on Motion level High), nothing while an app is hidden.");
        } else h += note(k === "solid" ? "The background colour from Colours, nothing moving: the lightest on the battery." : "Meridian: each app's own living picture with the gyroscope. The default.");
        break;
      }
      case "apps":
        h += note("Changes for one app only, on top of the suite's theme.")
          + '<div class="tw-seg">' + ["chat", "gaming", "parallel", "nullcloud", "core"].map(function (a) { return '<button type="button" data-ts-app="' + a + '" class="' + (st.app === a ? "on" : "") + '">' + a.charAt(0).toUpperCase() + a.slice(1) + "</button>"; }).join("") + "</div>";
        h += col(st, "colors.accent", "Accent") + col(st, "colors.bg", "Background");
        h += title("Background") + '<div class="tw-seg u-wrap">' + ["", "meridian", "aurora", "nebula", "mesh", "waves", "grid", "stars", "solid"].map(function (x) { return '<button type="button" data-ts-set="bg.kind" data-ts-v="' + esc(JSON.stringify(x)) + '" class="' + ((get(st, "bg.kind") || "") === x ? "on" : "") + '">' + esc(x ? KIND_TEXT[x] : "Same as the suite") + "</button>"; }).join("") + "</div>";
        h += title("Icon set") + seg(st, "icons.pack", [["", "Same as the suite"], ["meridian", "Meridian"], ["lucide", "Lucide"], ["tabler", "Tabler"], ["phosphor", "Phosphor"]]);
        if (st.app === "core") h += note("Core's own screen keeps its UEFI look (Main › Look); these changes reach the parts Core shares with the apps.");
        break;
      case "credits": {
        var seen = {};
        h += note("Every palette from an open project keeps its credit; its colours were read from the project's own files. The licences ship with Meridian (third/themes).");
        (W.MERIDIAN_THEME_PRESETS || []).map(function (t) { return t.credit; }).concat(Object.keys(W.MERIDIAN_ICONS || {}).map(function (k) { var p = W.MERIDIAN_ICONS[k]; return { project: p.name, licence: p.licence, url: p.url }; })).forEach(function (c) {
          if (!c || seen[c.project]) return; seen[c.project] = 1;
          h += '<div class="tw-opt"><div class="tw-l"><b>' + esc(c.project) + "</b><span>" + esc(c.licence) + " · " + esc(c.url) + "</span></div></div>";
        });
        break;
      }
      case "share":
        h += note("A theme is plain text. Copy it to share; paste one to try it.") + '<textarea class="u-json" data-ts-json="1" rows="9" spellcheck="false">' + esc(JSON.stringify(T() ? T().clean(d.meridian ? { name: "Meridian" } : d) : d, null, 1)) + "</textarea>"
          + '<div class="tw-acts"><button type="button" class="tw-b" data-ts="copy">Copy</button><button type="button" class="tw-b" data-ts="paste">Use the pasted theme</button></div>';
        break;
    }
    return h;
  }

  function render(st) {
    var d = st.draft;
    return '<div data-ts-root="1"><div class="u-box"><h3>Theme Studio<span>' + esc(d.meridian ? "Meridian" : d.name || "Custom") + "</span></h3>" + previewCard(st) + contrastHtml(st) + "</div>"
      + '<div class="tw-tabs">' + TABS.map(function (t) { return '<button type="button" data-ts-tab="' + t[0] + '" class="' + (st.tab === t[0] ? "on" : "") + '">' + t[1] + "</button>"; }).join("") + "</div>"
      + '<div class="u-box">' + body(st) + "</div>"
      + '<div class="tw-acts"><button type="button" class="tw-b" data-ts="reset">Back to Meridian</button></div>'
      + (st.msg ? '<div class="u-note" role="status">' + esc(st.msg) + "</div>" : "") + "</div>";
  }

  function click(b, st) {
    var a = function (n) { return b.getAttribute(n); }, has = function (n) { return b.hasAttribute(n); };
    if (has("data-ts-tab")) { st.tab = a("data-ts-tab"); st.msg = ""; return false; }
    if (has("data-ts-app")) { st.app = a("data-ts-app"); return false; }
    if (has("data-ts-seedmode")) { st.seedMode = a("data-ts-seedmode"); return false; }
    if (has("data-ts-set")) { var v = JSON.parse(a("data-ts-v")); set(st, a("data-ts-set"), v === "" ? null : v); return true; }
    if (has("data-ts-clear")) { set(st, a("data-ts-clear"), null); return true; }
    if (has("data-ts-fix")) { set(st, "colors." + a("data-ts-fix"), a("data-ts-to")); return true; }
    if (has("data-look")) { var x = looks()[Number(a("data-look"))]; if (!x) return false; st.draft = JSON.parse(JSON.stringify(x.t)); if (!st.draft.meridian && !st.draft.bg) ownGround(st.draft); st.msg = ""; return true; }
    var D = W.document;
    switch (a("data-ts")) {
      case "seed": {
        var sv = D && D.querySelector ? D.querySelector("[data-ts-seedcol]") : null, made = sv && T() ? T().fromSeed(sv.value, st.seedMode || "dark") : null;
        if (!made) { st.msg = "The theme engine is not loaded."; return false; }
        var d = st.draft; delete d.meridian; delete d.credit; d.name = made.name; d.mode = made.mode; d.seed = made.seed; d.colors = made.colors;
        ownGround(d);
        st.msg = "Palette made from " + made.seed + ". Change any colour below."; return true;
      }
      /* J10 the palette from the wallpaper's accent (Core: wallpaper.colour), made like any one-colour palette, staged until Save */
      case "wallpaper": {
        var wc = null; try { wc = W.MeridianCore && typeof W.MeridianCore.call === "function" ? JSON.parse(W.MeridianCore.call("wallpaper.colour", "{}") || "null") : null; } catch (e) { wc = null; }
        if (!wc || !wc.ok) { st.msg = (wc && wc.why) || "Core did not read the wallpaper's colour."; return false; }
        var mw = T() ? T().fromSeed(wc.hex, st.seedMode || "dark") : null;
        if (!mw) { st.msg = "The theme engine is not loaded."; return false; }
        var dw = st.draft; delete dw.meridian; delete dw.credit; dw.name = "Wallpaper"; dw.mode = mw.mode; dw.seed = mw.seed; dw.colors = mw.colors;
        ownGround(dw);
        st.msg = "Palette made from your wallpaper's colour " + wc.hex + ". Save to use it; Reset brings Meridian back."; return true;
      }
      case "reset": st.draft = { name: "Meridian", meridian: true }; st.msg = ""; return true;
      case "copy": { var tx = D && D.querySelector ? D.querySelector("[data-ts-json]") : null; if (tx) { try { W.navigator.clipboard.writeText(tx.value); st.msg = "Copied."; } catch (e) { st.msg = "Copy it from the box."; } } return false; }
      case "paste": {
        var tj = D && D.querySelector ? D.querySelector("[data-ts-json]") : null, o = null;
        try { o = JSON.parse(tj ? tj.value : ""); } catch (e) { o = null; }
        var c = o && T() ? T().clean(o) : null;
        if (!c) { st.msg = "That is not a theme."; return false; }
        st.draft = c; st.msg = "Loaded \"" + c.name + "\". It changes on Save & Exit."; return true;
      }
    }
    return false;
  }

  function input(e, st) {
    if (e.hasAttribute("data-ts-rng")) { set(st, e.getAttribute("data-ts-rng"), Number(e.value)); var bl = e.nextElementSibling; if (bl) bl.textContent = e.value; return true; }
    if (e.hasAttribute("data-ts-col")) { set(st, e.getAttribute("data-ts-col"), e.value); return true; }
    return false;
  }

  function paint(root, st) {
    if (!root || !root.querySelector || !T() || typeof T().preview !== "function") return;
    var cv = root.querySelector("[data-ts-prev]");
    if (cv) try { T().preview(cv, st.draft); } catch (e) { }
  }

  W.CoreThemeStudio = { TABS: TABS, looks: looks, render: render, click: click, input: input, paint: paint };
})(typeof window === "undefined" ? globalThis : window);
