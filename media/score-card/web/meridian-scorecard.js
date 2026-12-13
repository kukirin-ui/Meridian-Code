/* MERIDIAN_SCORECARD  meridian-scorecard.js: a finished run's own numbers as a picture, to share.
   After a Meridian Index or a speed test, one tap: "MERIDIAN INDEX 72 · 18 t/s · <the phone's chip> · <model>" in the
   page's theme colours, drawn by the media painter (MeridianRender, the one painter) and sent through Android's share
   sheet (front/shell ShareOut). The numbers come from the run's own record; nothing is typed or estimated, and a number
   the run does not have is left out.
     MeridianScoreCard.card(kind, run, extra) -> { ok, title, big, unit, lines } or { ok: false, why }
     MeridianScoreCard.scene(card, colours)   -> a painter scene, 1080 x 608
     MeridianScoreCard.share(kind, run, extra) -> "ok" or why not */
(function (W) {
  "use strict";
  if (W.MeridianScoreCard) return;
  var CW = 1080, CH = 608;
  function fmt(n, d) { n = Number(n); return n === n && isFinite(n) ? (d ? (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) : String(Math.round(n))) : ""; }
  function has(n) { n = Number(n); return n === n && isFinite(n) && n > 0; }

  /* what the card says, from the run's own record. kind: "index" (Model Lab › Index) or "speed" (Model Lab › Speed) */
  function card(kind, run, extra) {
    run = run || {}; extra = extra || {};
    var model = String(run.model || extra.model || "").trim(), chip = String(run.gpu || extra.chip || "").trim(), when = String(run.at || "").slice(0, 10);
    if (kind === "index") {
      if (!has(run.meridian) && run.meridian !== 0) return { ok: false, why: "This run has no Meridian Index." };
      var tps = run.eff && has(run.eff.tps) ? fmt(run.eff.tps, 1) + " t/s" : "";
      return { ok: true, kind: kind, title: "MERIDIAN INDEX" + (run.v ? " " + String(run.v).toUpperCase() : ""), big: fmt(run.meridian), unit: "of 100",
        lines: [[has(run.bare) || run.bare === 0 ? "Alone " + fmt(run.bare) : "", tps].filter(Boolean).join(" · "), [chip, model].filter(Boolean).join(" · "), when].filter(Boolean) };
    }
    if (kind === "speed") {
      if (!has(run.tg)) return { ok: false, why: "This run has no speed." };
      return { ok: true, kind: kind, title: "MERIDIAN SPEED TEST", big: fmt(run.tg, 1), unit: "t/s writing",
        lines: [has(run.pp) ? "Reading " + fmt(run.pp) + " t/s" + (has(run.ppN) ? " · " + fmt(run.ppN) + " tokens" : "") : "", [chip, model].filter(Boolean).join(" · "), when].filter(Boolean) };
    }
    return { ok: false, why: "No score card for " + kind + "." };
  }

  /* the theme's colours, as the page shows them (front/theme variables), else Meridian's own */
  function colours() {
    var out = { bg: [4, 6, 11], fg: [238, 241, 248], accent: [79, 209, 255], muted: [123, 136, 161], panel: [14, 18, 28] };
    try {
      var D = W.document, st = D && W.getComputedStyle ? W.getComputedStyle(D.documentElement) : null;
      var read = function (names) { for (var i = 0; i < names.length; i++) { var v = st && st.getPropertyValue ? String(st.getPropertyValue(names[i]) || "").trim() : ""; var c = parse(v); if (c) return c; } return null; };
      out.bg = read(["--th-bg", "--mf-bg", "--u-bg"]) || out.bg;
      out.fg = read(["--th-text", "--u-fg"]) || out.fg;
      out.accent = read(["--th-accent", "--mf-a", "--u-a"]) || out.accent;
      out.muted = read(["--th-muted"]) || out.muted;
    } catch (e) { }
    out.panel = [Math.min(255, out.bg[0] + 12), Math.min(255, out.bg[1] + 14), Math.min(255, out.bg[2] + 20)];
    return out;
  }
  function parse(v) {
    var m = /^#([0-9a-f]{6})$/i.exec(v);
    if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)];
    m = /^#([0-9a-f]{3})$/i.exec(v);
    if (m) return [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16)];
    m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(v);
    return m ? [+m[1], +m[2], +m[3]] : null;
  }

  function scene(c, col) {
    col = col || colours();
    var ops = [
      { op: "rect", x: 0, y: 0, w: CW, h: CH, fill: col.bg },
      { op: "rect", x: 40, y: 40, w: CW - 80, h: CH - 80, fill: col.panel },
      { op: "rect", x: 40, y: 40, w: 10, h: CH - 80, fill: col.accent },
      { op: "text", x: 90, y: 80, text: c.title, fill: col.accent, size: 40 },
      { op: "text", x: 90, y: 150, text: c.big, fill: col.fg, size: 150 },
      { op: "text", x: 90 + Math.max(1, String(c.big).length) * 92, y: 262, text: c.unit, fill: col.muted, size: 40 }
    ];
    (c.lines || []).slice(0, 3).forEach(function (t, i) { ops.push({ op: "text", x: 90, y: 380 + i * 58, text: t, fill: i === 0 ? col.fg : col.muted, size: 38 }); });
    ops.push({ op: "text", x: CW - 330, y: CH - 100, text: "Meridian · on this phone", fill: col.muted, size: 28 });
    return { w: CW, h: CH, bg: col.bg, ops: ops };
  }

  function share(kind, run, extra) {
    var c = card(kind, run, extra);
    if (!c.ok) return c.why;
    if (!W.MeridianShareOut || typeof W.MeridianShareOut.file !== "function") return "Sharing works in the app, through Android's share sheet.";
    var R = W.MeridianRender;
    if (!R || typeof R.render !== "function") return "The media painter is not on this page.";
    var pic = R.render(scene(c));
    if (!pic || !pic.ok || !pic.png) return (pic && pic.why) || "The card could not be drawn.";
    var name = "Meridian " + (kind === "index" ? "Index" : "speed") + " " + String((run && run.model) || (extra && extra.model) || "").slice(0, 40) + ".png";
    return String(W.MeridianShareOut.file(name, "image/png", String(pic.png).replace(/^data:[^,]*,/, "")));
  }

  W.MeridianScoreCard = { card: card, scene: scene, colours: colours, share: share, W: CW, H: CH };
  if (typeof module !== "undefined" && module.exports) module.exports = W.MeridianScoreCard;
})(typeof window !== "undefined" ? window : globalThis);
