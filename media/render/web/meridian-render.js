/* MEDIA_RENDER  meridian-render.js: the media engine's painter.
   A scene in, a picture out. Image, frames, a lit solid, an SVG, and a WAV.
   It paints only the operations the scene names. Anything else is skipped and said.
   The same scene is the same picture. No clock, no network, no model.
     MeridianRender.sceneOf(text) -> { scene } or { bad, why } or null
     MeridianRender.render(scene) -> { ok, w, h, fps (0: not named), png, frames, svg, wav, hz, code, note, why } */
(function (W) {
  "use strict";
  if (W.MeridianRender) return;
  var OPS = { rect: 1, disc: 1, line: 1, poly: 1, text: 1, grad: 1, box3d: 1, mesh: 1 };
  var BUDGET = 96 * 1024 * 1024, MAX_OPS = 1024;
  var FONT = {
    A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
    D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    G: ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
    H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
    J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
    K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
    X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
    Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
    "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
    ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
    "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"]
  };

  function u8(n) { return new Uint8Array(n); }
  function put32(a, i, n) { a[i] = (n >>> 24) & 255; a[i + 1] = (n >>> 16) & 255; a[i + 2] = (n >>> 8) & 255; a[i + 3] = n & 255; }
  var CRC = (function () {
    var t = new Uint32Array(256), n, k, c;
    for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c; }
    return function (bytes) { var x = 0xffffffff, i; for (i = 0; i < bytes.length; i++) x = t[(x ^ bytes[i]) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  })();
  function adler(bytes) { var a = 1, b = 0, i; for (i = 0; i < bytes.length; i++) { a = (a + bytes[i]) % 65521; b = (b + a) % 65521; } return ((b << 16) | a) >>> 0; }
  function zlibStore(raw) {
    var out = u8(raw.length + 5 * Math.max(1, Math.ceil(raw.length / 65535)) + 6), o = 2, i = 0, n;
    out[0] = 0x78; out[1] = 0x01;
    do {
      n = Math.min(65535, raw.length - i);
      out[o++] = i + n >= raw.length ? 1 : 0; out[o++] = n & 255; out[o++] = (n >> 8) & 255; out[o++] = (~n) & 255; out[o++] = ((~n) >> 8) & 255;
      out.set(raw.subarray(i, i + n), o); o += n; i += n;
    } while (i < raw.length);
    put32(out, o, adler(raw));
    return out;
  }
  /* The picture's bytes made small (RFC 1951, one block of fixed codes): a pixel that repeats its left neighbour or the one
     above it is written as a copy, so a flat picture of 4 MB goes to a few KB and fits a chat or a job's answer. Only those two
     distances are tried: it stays quick on a phone, and the same picture gives the same bytes. A photograph that
     would not get smaller is stored as it is. */
  var LEN = (function () {   /* length 3..258 -> [code, extra bits, value of the extra bits] */
    var t = [], base = 3, code, extra, i;
    for (code = 257; code < 285; code++) {
      extra = code < 265 ? 0 : (code - 261) >> 2;
      for (i = 0; i < 1 << extra && base + i < 258; i++) t[base + i] = [code, extra, i];
      base += 1 << extra;
    }
    t[258] = [285, 0, 0];
    return t;
  })();
  function distOf(d) { var c = 0, base = 1, extra = 0; for (;;) { extra = c < 4 ? 0 : (c - 2) >> 1; if (d < base + (1 << extra)) return [c, extra, d - base]; base += 1 << extra; c++; } }
  function rev(v, n) { var r = 0; while (n--) { r = (r << 1) | (v & 1); v >>= 1; } return r; }
  var LIT = (function () {   /* the fixed literal and length codes, already turned round for writing: [bits, how many] */
    var t = [], i;
    for (i = 0; i < 288; i++) t[i] = i < 144 ? [rev(0x30 + i, 8), 8] : i < 256 ? [rev(0x190 + i - 144, 9), 9] : i < 280 ? [rev(i - 256, 7), 7] : [rev(0xc0 + i - 280, 8), 8];
    return t;
  })();
  function zlibPacked(raw, row) {
    var out = u8(raw.length + (raw.length >> 3) + 64), o = 2, acc = 0, have = 0, i = 0, n = raw.length, near = distOf(4), far = row <= 32768 ? distOf(row) : null;
    function put(v, bits) { acc |= v << have; have += bits; while (have >= 8) { out[o++] = acc & 255; acc >>>= 8; have -= 8; } }
    function run(d) { var m = 0, top = Math.min(258, n - i); while (m < top && raw[i + m] === raw[i + m - d]) m++; return m; }
    out[0] = 0x78; out[1] = 0x01;
    put(1, 1); put(1, 2);
    while (i < n) {
      var a = i >= 4 ? run(4) : 0, b = far && a < 258 && i >= row ? run(row) : 0, m = Math.max(a, b);
      if (m >= 3) {
        var l = LEN[m], d = b > a ? far : near;
        put(LIT[l[0]][0], LIT[l[0]][1]); if (l[1]) put(l[2], l[1]);
        put(rev(d[0], 5), 5); if (d[1]) put(d[2], d[1]);
        i += m;
      } else { put(LIT[raw[i]][0], LIT[raw[i]][1]); i++; }
    }
    put(LIT[256][0], LIT[256][1]); if (have) put(0, 8 - have);
    var s = adler(raw); put32(out, o, s); o += 4;
    return o < n ? out.subarray(0, o) : zlibStore(raw);
  }
  function chunk(type, data) {
    var body = u8(4 + 4 + data.length + 4), i;
    put32(body, 0, data.length);
    for (i = 0; i < 4; i++) body[4 + i] = type.charCodeAt(i);
    body.set(data, 8);
    put32(body, 8 + data.length, CRC(body.subarray(4, 8 + data.length)));
    return body;
  }
  function b64(bytes) {
    var s = "", i, n = 4096;
    for (i = 0; i < bytes.length; i += n) {
      var part = bytes.subarray(i, Math.min(bytes.length, i + n)), k, row = "";
      for (k = 0; k < part.length; k++) row += String.fromCharCode(part[k]);
      s += row;
    }
    return W.btoa(s);
  }
  function png(px, w, h) {
    var raw = u8((w * 4 + 1) * h), y, x, o = 0, p;
    for (y = 0; y < h; y++) { raw[o++] = 0; for (x = 0; x < w; x++) { p = (y * w + x) * 4; raw[o++] = px[p]; raw[o++] = px[p + 1]; raw[o++] = px[p + 2]; raw[o++] = px[p + 3]; } }
    var ihdr = u8(13); put32(ihdr, 0, w); put32(ihdr, 4, h); ihdr[8] = 8; ihdr[9] = 6;
    var parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlibPacked(raw, w * 4 + 1)), chunk("IEND", u8(0))];
    var len = 0, i; for (i = 0; i < parts.length; i++) len += parts[i].length;
    var all = u8(len), at = 0;
    for (i = 0; i < parts.length; i++) { all.set(parts[i], at); at += parts[i].length; }
    return b64(all);
  }
  function clamp(n, lo, hi, dflt) { n = Number(n); if (n !== n) n = dflt; n = n | 0; return n < lo ? lo : n > hi ? hi : n; }
  function rgb(c) {
    if (!c || c.length < 3) return null;
    var o = [], i, n;
    for (i = 0; i < 3; i++) { n = Number(c[i]); if (n !== n) return null; o.push(Math.max(0, Math.min(255, n | 0))); }
    return o;
  }
  function num(v, t) {
    if (Array.isArray(v) && v.length === 2) { var a = Number(v[0]), b = Number(v[1]); if (a !== a || b !== b) return null; return a + (b - a) * t; }
    var n = Number(v); return n === n ? n : null;
  }
  function dot(px, w, h, x, y, c) {
    x = x | 0; y = y | 0; if (x < 0 || y < 0 || x >= w || y >= h) return;
    var p = (y * w + x) * 4; px[p] = c[0]; px[p + 1] = c[1]; px[p + 2] = c[2]; px[p + 3] = 255;
  }
  function fill(px, c) { var i; for (i = 0; i < px.length; i += 4) { px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; } }
  function disc(px, w, h, cx, cy, r, c) {
    var y, x; r = Math.abs(r);
    for (y = -r; y <= r; y++) for (x = -r; x <= r; x++) if (x * x + y * y <= r * r) dot(px, w, h, cx + x, cy + y, c);
  }
  function rect(px, w, h, x0, y0, rw, rh, c) { var y, x; for (y = 0; y < rh; y++) for (x = 0; x < rw; x++) dot(px, w, h, x0 + x, y0 + y, c); }
  function line(px, w, h, x0, y0, x1, y1, c) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx - dy, n = 0;
    while (n++ < w + h + 4) { dot(px, w, h, x0, y0, c); if (x0 === x1 && y0 === y1) break; var e2 = 2 * e; if (e2 > -dy) { e -= dy; x0 += sx; } if (e2 < dx) { e += dx; y0 += sy; } }
  }
  function poly(px, w, h, pts, c) {
    if (pts.length < 3) return;
    var minY = 1e9, maxY = -1e9, i, y, x;
    for (i = 0; i < pts.length; i++) { if (pts[i][1] < minY) minY = pts[i][1]; if (pts[i][1] > maxY) maxY = pts[i][1]; }
    minY = Math.max(0, Math.ceil(minY)); maxY = Math.min(h - 1, Math.floor(maxY));
    for (y = minY; y <= maxY; y++) {
      var xs = [];
      for (i = 0; i < pts.length; i++) {
        var p = pts[i], q = pts[(i + 1) % pts.length];
        if (p[1] === q[1]) continue;
        if ((y >= p[1] && y < q[1]) || (y >= q[1] && y < p[1])) xs.push(p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]));
      }
      xs.sort(function (a, b) { return a - b; });
      for (i = 0; i + 1 < xs.length; i += 2) {
        var x0 = Math.max(0, Math.ceil(xs[i])), x1 = Math.min(w - 1, Math.floor(xs[i + 1]));
        for (x = x0; x <= x1; x++) dot(px, w, h, x, y, c);
      }
    }
  }
  /* the built-in capitals; k: each dot k x k (a text's size 12 is k 1, 24 is k 2, ...) */
  function text(px, w, h, x, y, s, c, k) {
    var i, row, col, g, ch, a, b;
    s = String(s || "").toUpperCase(); k = Math.max(1, k | 0);
    for (i = 0; i < s.length; i++) {
      ch = s.charAt(i); g = FONT[ch];
      if (!g) continue;
      for (row = 0; row < 7; row++) for (col = 0; col < 5; col++) if (g[row].charAt(col) === "1")
        for (a = 0; a < k; a++) for (b = 0; b < k; b++) dot(px, w, h, x + (i * 6 + col) * k + b, y + row * k + a, c);
    }
  }
  function grad(px, w, h, c0, c1) {
    var y, x, k, c, p;
    for (y = 0; y < h; y++) {
      k = h === 1 ? 0 : y / (h - 1);
      c = [c0[0] + (c1[0] - c0[0]) * k | 0, c0[1] + (c1[1] - c0[1]) * k | 0, c0[2] + (c1[2] - c0[2]) * k | 0];
      for (x = 0; x < w; x++) { p = (y * w + x) * 4; px[p] = c[0]; px[p + 1] = c[1]; px[p + 2] = c[2]; px[p + 3] = 255; }
    }
  }
  function norm(a, b, c) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z) || 1;
    return [x / l, y / l, z / l];
  }
  /* the light stands still in the room, above and in front on the left; the solid turns under it. Its own normal is turned with
     it (before, the light turned along and the side one looks at stayed dark), the sides away from the light keep a cool share */
  var LIGHT = [-0.4, 0.62, -0.675], PITCH = 0.46;
  function turned(x, y, z, yaw) {
    var c = Math.cos(yaw), s = Math.sin(yaw), xr = x * c + z * s, zr = -x * s + z * c, a = Math.cos(PITCH), b = Math.sin(PITCH);
    return [xr, y * a + zr * b, -y * b + zr * a];
  }
  function shade(col, nrm, yaw) {
    var n = turned(nrm[0], nrm[1], nrm[2], yaw || 0), d = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]), k = 0.4 + 0.72 * d, cool = (1 - d) * 14;
    return [Math.min(255, col[0] * k) | 0, Math.min(255, col[1] * k + cool * 0.4) | 0, Math.min(255, col[2] * k + cool) | 0];
  }
  /* size: how far the solid reaches from its middle; it fills the picture and never leaves it, also when it turns */
  function project(x, y, z, yaw, w, h, size) {
    var p = turned(x, y, z, yaw), far = 2.6 * size, f = Math.min(w, h) * 0.46 * Math.sqrt(far * far - size * size) / size / far * far, zc = p[2] + far;
    if (zc < 0.25 * size) zc = 0.25 * size;
    return { x: w / 2 + p[0] * f / zc, y: h / 2 - p[1] * f / zc, z: zc };
  }
  function tri(px, zb, w, h, a, b, c, col) {
    var minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))), maxX = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    var minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))), maxY = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    var den = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (Math.abs(den) < 1e-6) return;
    var y, x;
    for (y = minY; y <= maxY; y++) for (x = minX; x <= maxX; x++) {
      var wa = ((b.y - c.y) * (x + 0.5 - c.x) + (c.x - b.x) * (y + 0.5 - c.y)) / den;
      var wb = ((c.y - a.y) * (x + 0.5 - c.x) + (a.x - c.x) * (y + 0.5 - c.y)) / den, wc = 1 - wa - wb;
      if (wa < 0 || wb < 0 || wc < 0) continue;
      var z = wa * a.z + wb * b.z + wc * c.z, i = y * w + x;
      if (z >= zb[i]) continue;
      zb[i] = z; var p = i * 4; px[p] = col[0]; px[p + 1] = col[1]; px[p + 2] = col[2]; px[p + 3] = 255;
    }
  }
  function reach(verts) { var m = 0; verts.forEach(function (v) { if (v) m = Math.max(m, Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 0); }); return m || 1; }
  function faces(px, zb, w, h, verts, idx, col, yaw, size) {
    var i, f, a, b, c, nrm, sh;
    for (i = 0; i < idx.length; i++) {
      f = idx[i]; if (!verts[f[0]] || !verts[f[1]] || !verts[f[2]]) continue;
      nrm = norm(verts[f[0]], verts[f[1]], verts[f[2]]); sh = shade(col, nrm, yaw);
      a = project(verts[f[0]][0], verts[f[0]][1], verts[f[0]][2], yaw, w, h, size);
      b = project(verts[f[1]][0], verts[f[1]][1], verts[f[1]][2], yaw, w, h, size);
      c = project(verts[f[2]][0], verts[f[2]][1], verts[f[2]][2], yaw, w, h, size);
      tri(px, zb, w, h, a, b, c, sh);
    }
  }
  var CUBE = [[-0.8, -0.8, -0.8], [0.8, -0.8, -0.8], [0.8, 0.8, -0.8], [-0.8, 0.8, -0.8], [-0.8, -0.8, 0.8], [0.8, -0.8, 0.8], [0.8, 0.8, 0.8], [-0.8, 0.8, 0.8]];
  var CUBE_F = [[4, 5, 6], [4, 6, 7], [1, 0, 3], [1, 3, 2], [0, 4, 7], [0, 7, 3], [5, 1, 2], [5, 2, 6], [3, 7, 6], [3, 6, 2], [0, 1, 5], [0, 5, 4]];
  function wave(px, w, h, hz, c) {
    var prev = null, x, y, p;
    for (x = 2; x < w - 1; x += 2) {
      y = (h / 2 + Math.sin((x / w) * 6.283185 * Math.max(1, Math.min(8, hz / 110))) * (h * 0.25)) | 0;
      p = [x, y]; if (prev) line(px, w, h, prev[0], prev[1], p[0], p[1], c); prev = p;
    }
  }
  function themeFont() {
    var fam = "";
    try {
      var doc = W.document, el = doc && (doc.body || doc.documentElement);
      if (el && typeof W.getComputedStyle === "function") {
        var st = W.getComputedStyle(el);
        if (st && st.getPropertyValue) fam = String(st.getPropertyValue("--mf-mono") || "").trim();
        if (!fam && st) fam = String(st.fontFamily || "").trim();
      }
    } catch (e) { }
    return fam || "sans-serif";
  }
  function canvasText(s, c, size) {
    var doc = W.document, canvas, ctx, width, data;
    if (!doc || typeof doc.createElement !== "function") return null;
    try {
      canvas = doc.createElement("canvas");
      if (!canvas || typeof canvas.getContext !== "function") return null;
      ctx = canvas.getContext("2d");
      if (!ctx || typeof ctx.fillText !== "function" || typeof ctx.getImageData !== "function") return null;
      size = Math.max(8, Math.min(160, size | 0 || 12));
      var tall = Math.ceil(size * 1.34);
      ctx.font = size + "px " + themeFont();
      width = Math.max(8, s.length * Math.ceil(size * 0.67));
      if (typeof ctx.measureText === "function") {
        var m = ctx.measureText(s);
        if (m && m.width > 0) width = Math.ceil(m.width);
      }
      if (width > 8192) width = 8192;
      canvas.width = width;
      canvas.height = tall;
      ctx.font = size + "px " + themeFont();
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
      ctx.fillText(s, 0, 0);
      data = ctx.getImageData(0, 0, width, tall);
    } catch (e) { return null; }
    if (!data || !data.data) return null;
    return { w: width, h: tall, data: data.data };
  }
  function blit(px, w, h, x, y, src, sw, sh) {
    var row, col, q;
    for (row = 0; row < sh; row++) for (col = 0; col < sw; col++) {
      q = (row * sw + col) * 4;
      if (!src[q + 3]) continue;
      dot(px, w, h, x + col, y + row, [src[q], src[q + 1], src[q + 2]]);
    }
  }
  /* canvas when the page has one (any letters, the theme's font). Otherwise the built-in capitals. size: the letters'
     height in px, 8 to 160 (12 when not given) */
  function drawText(px, w, h, x, y, s, c, size) {
    s = String(s || "");
    if (!s) return "";
    size = Math.max(8, Math.min(160, Number(size) || 12));
    var bmp = canvasText(s, c, size);
    if (bmp) { blit(px, w, h, x, y, bmp.data, bmp.w, bmp.h); return "canvas"; }
    text(px, w, h, x, y, s, c, Math.round(size / 12));
    return "fallback";
  }
  /* all solids of a scene, drawn together at up to twice the size and laid over the picture with soft edges */
  function solids(px, w, h, list) {
    var k = w * h <= 512 * 512 ? 2 : 1, W2 = w * k, H2 = h * k, big = u8(W2 * H2 * 4), zb = new Float32Array(W2 * H2), size = 0, x, y, i, a, b, p, q, n = k * k, r, g, bl, c;
    zb.fill(1e9); list.forEach(function (o) { size = Math.max(size, reach(o.verts)); }); list.forEach(function (o) { faces(big, zb, W2, H2, o.verts, o.idx, o.col, o.yaw, size); });
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      r = g = bl = c = 0;
      for (b = 0; b < k; b++) for (a = 0; a < k; a++) { q = ((y * k + b) * W2 + x * k + a) * 4; if (big[q + 3]) { r += big[q]; g += big[q + 1]; bl += big[q + 2]; c++; } }
      if (!c) continue; p = (y * w + x) * 4; i = n - c;
      px[p] = (r + px[p] * i) / n; px[p + 1] = (g + px[p + 1] * i) / n; px[p + 2] = (bl + px[p + 2] * i) / n; px[p + 3] = 255;
    }
  }
  function paint(scene, w, h, bg, ops, t, skipped, letter) {
    var px = u8(w * h * 4), i, three = [];
    fill(px, bg);
    if (scene.photo && scene.photo.rgba) underlay(px, w, h, scene.photo);
    for (i = 0; i < ops.length; i++) {
      var o = ops[i] || {}, name = String(o.op || "");
      if (!OPS[name]) { skipped.push(name || "unnamed"); continue; }
      var col = rgb(o.fill || o.colour || o.stroke);
      if (name === "grad") {
        var c0 = rgb(o.from), c1 = rgb(o.to);
        if (!c0 || !c1) { skipped.push("grad"); continue; }
        grad(px, w, h, c0, c1); continue;
      }
      if (name === "box3d" || name === "mesh") {
        if (!col) { skipped.push(name); continue; }
        var yaw = num(o.spin, t); if (yaw == null) yaw = 0;
        var verts = name === "box3d" ? CUBE : o.verts, idx = name === "box3d" ? CUBE_F : o.faces;
        if (!verts || !idx) { skipped.push(name); continue; }
        three.push({ verts: verts, idx: idx, col: col, yaw: yaw * 6.283185 });
        if (!ops.slice(i + 1).some(function (n) { return n && (n.op === "box3d" || n.op === "mesh"); })) solids(px, w, h, three);
        continue;
      }
      if (!col) { skipped.push(name); continue; }
      if (name === "disc") { var cx = num(o.x, t), cy = num(o.y, t), r = num(o.r, t); if (cx == null || cy == null || r == null) { skipped.push("disc"); continue; } disc(px, w, h, cx, cy, r, col); }
      else if (name === "rect") { var x = num(o.x, t), y = num(o.y, t), rw = num(o.w, t), rh = num(o.h, t); if (x == null || y == null || rw == null || rh == null) { skipped.push("rect"); continue; } rect(px, w, h, x | 0, y | 0, Math.abs(rw) | 0, Math.abs(rh) | 0, col); }
      else if (name === "line") { var x0 = num(o.x, t), y0 = num(o.y, t), x1 = num(o.x2, t), y1 = num(o.y2, t); if (x0 == null || y0 == null || x1 == null || y1 == null) { skipped.push("line"); continue; } line(px, w, h, x0, y0, x1, y1, col); }
      else if (name === "poly") {
        var pts = [], k, bad = false;
        for (k = 0; k < (o.pts || []).length && k < 12; k++) { var px0 = num(o.pts[k][0], t), py = num(o.pts[k][1], t); if (px0 == null || py == null) bad = true; else pts.push([px0, py]); }
        if (bad || pts.length < 3) { skipped.push("poly"); continue; }
        poly(px, w, h, pts, col);
      } else if (name === "text") {
        var tx = num(o.x, t), ty = num(o.y, t), how;
        if (tx == null || ty == null) { skipped.push("text"); continue; }
        how = drawText(px, w, h, tx | 0, ty | 0, o.text, col, o.size);
        if (letter && how) letter.how = how;
      }
    }
    return px;
  }
  function esc(s) { var map = { "&": "amp", "<": "lt", ">": "gt", "\"": "quot" }; return String(s).replace(/[&<>"]/g, function (c) { return "&" + map[c] + ";"; }); }
  function svgOf(scene, w, h, bg, ops) {
    var body = "", i;
    for (i = 0; i < ops.length; i++) {
      var o = ops[i] || {}, col = rgb(o.fill || o.colour || o.stroke), f;
      if (!col || o.op === "box3d" || o.op === "mesh" || o.op === "grad") continue;
      f = "rgb(" + col[0] + "," + col[1] + "," + col[2] + ")";
      if (o.op === "disc") body += '<circle cx="' + num(o.x, 0) + '" cy="' + num(o.y, 0) + '" r="' + Math.abs(num(o.r, 0)) + '" fill="' + f + '"/>';
      else if (o.op === "rect") body += '<rect x="' + num(o.x, 0) + '" y="' + num(o.y, 0) + '" width="' + Math.abs(num(o.w, 0)) + '" height="' + Math.abs(num(o.h, 0)) + '" fill="' + f + '"/>';
      else if (o.op === "line") body += '<line x1="' + num(o.x, 0) + '" y1="' + num(o.y, 0) + '" x2="' + num(o.x2, 0) + '" y2="' + num(o.y2, 0) + '" stroke="' + f + '"/>';
      else if (o.op === "poly") body += '<polygon points="' + (o.pts || []).slice(0, 12).map(function (p) { return num(p[0], 0) + "," + num(p[1], 0); }).join(" ") + '" fill="' + f + '"/>';
      else if (o.op === "text") { var fs = Math.max(8, Math.min(160, Number(o.size) || 8)); body += '<text x="' + num(o.x, 0) + '" y="' + (num(o.y, 0) + Math.round(fs * 0.9)) + '" fill="' + f + '" font-size="' + fs + '">' + esc(String(o.text || "")) + "</text>"; }
    }
    if (!body) return "";
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '"><rect width="' + w + '" height="' + h + '" fill="rgb(' + bg[0] + "," + bg[1] + "," + bg[2] + ')"/>' + body + "</svg>";
  }
  function wav(tracks) {
    var rate = 22050, seconds = Math.max(0.05, Math.min(600, Number(tracks.seconds) || 0.4)), n = (rate * seconds) | 0;
    var pcm = new Int16Array(n), seed = 1, i, k, s, env, sum;
    function rnd() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
    var list = (tracks.tracks || []).slice(0, 4);
    for (i = 0; i < n; i++) {
      env = 1; var p = i / n; if (p < 0.02) env = p / 0.02; else if (p > 0.9) env = (1 - p) / 0.1;
      sum = 0;
      for (k = 0; k < list.length; k++) {
        var tr = list[k], hz = Math.max(20, Math.min(4000, Number(tr.hz) || 440)), g = Math.max(0, Math.min(1, Number(tr.gain == null ? 0.4 : tr.gain)));
        var ph = (i * hz / rate) % 1, wave = String(tr.wave || "sine"), a = 0;
        if (wave === "square") a = ph < 0.5 ? 1 : -1;
        else if (wave === "saw") a = ph * 2 - 1;
        else if (wave === "noise") a = rnd() * 2 - 1;
        else a = Math.sin(ph * 6.283185);
        sum += a * g * env;
      }
      if (sum > 1) sum = 1; if (sum < -1) sum = -1;
      pcm[i] = sum * 32767;
    }
    var data = n * 2, all = u8(44 + data);
    function str(at, t) { var j; for (j = 0; j < t.length; j++) all[at + j] = t.charCodeAt(j); }
    str(0, "RIFF"); put32(all, 4, 36 + data); all[4] = (36 + data) & 255; all[5] = ((36 + data) >> 8) & 255; all[6] = ((36 + data) >> 16) & 255; all[7] = ((36 + data) >> 24) & 255;
    str(8, "WAVE"); str(12, "fmt "); all[16] = 16; all[20] = 1; all[22] = 1;
    all[24] = rate & 255; all[25] = (rate >> 8) & 255; all[26] = (rate >> 16) & 255; all[27] = (rate >> 24) & 255;
    var br = rate * 2; all[28] = br & 255; all[29] = (br >> 8) & 255; all[30] = (br >> 16) & 255; all[31] = (br >> 24) & 255;
    all[32] = 2; all[34] = 16; str(36, "data"); all[40] = data & 255; all[41] = (data >> 8) & 255; all[42] = (data >> 16) & 255; all[43] = (data >> 24) & 255;
    for (i = 0; i < n; i++) { s = pcm[i]; all[44 + i * 2] = s & 255; all[45 + i * 2] = (s >> 8) & 255; }
    return { b64: b64(all), hz: Number((list[0] && list[0].hz) || 440), samples: n };
  }
  function sceneOf(text) {
    var t = String(text || ""), marked = /SCENE\s*:/i.test(t), whole = /^\s*\{/.test(t);
    if (!marked && !whole) return null;
    var s = marked ? t.slice(t.search(/SCENE\s*:/i)) : t, a = s.indexOf("{");
    if (a < 0) return { bad: true, why: "The scene did not parse." };
    var n = 0, q = false, j, ch;
    for (j = a; j < s.length; j++) {
      ch = s.charAt(j);
      if (q) { if (ch === "\\") { j++; continue; } if (ch === "\"") q = false; continue; }
      if (ch === "\"") q = true;
      else if (ch === "{") n++;
      else if (ch === "}" && --n === 0) { try { return { scene: JSON.parse(s.slice(a, j + 1)) }; } catch (e) { return { bad: true, why: "The scene did not parse." }; } }
    }
    return { bad: true, why: "The scene did not parse." };
  }
  function render(scene) {
    if (!scene || typeof scene !== "object") return { ok: false, why: "nothing to render" };
    var audio = scene.audio && Array.isArray(scene.audio.tracks) ? scene.audio : null;
    var photo = scene.photo && scene.photo.rgba ? scene.photo : null;
    var askedW = Number(scene.w), askedH = Number(scene.h);
    var w = clamp(scene.w, 8, 2048, 96), h = clamp(scene.h, 8, 2048, 96);
    var asked = Number(scene.frames);
    if (asked !== asked || asked < 1) asked = 1;
    asked = Math.floor(asked);
    if (asked > 1e9) asked = 1e9;
    var per = w * h * 4, room = Math.floor(BUDGET / per);
    if (room < 1) room = 1;
    var framesN = asked > room ? room : asked;
    var cuts = [];
    if ((askedW === askedW && askedW > w) || (askedH === askedH && askedH > h)) cuts.push("Cut to " + w + "x" + h + ".");
    if (asked > framesN) cuts.push("Cut to " + framesN + " frames so it fits in memory.");
    if (w * h * 4 * framesN > BUDGET) {
      var scale = Math.sqrt(BUDGET / (w * h * 4 * framesN));
      var nw = Math.max(8, Math.min(2048, Math.floor(w * scale))), nh = Math.max(8, Math.min(2048, Math.floor(h * scale)));
      while (nw * nh * 4 * framesN > BUDGET && (nw > 8 || nh > 8)) { if (nw >= nh && nw > 8) nw--; else if (nh > 8) nh--; else break; }
      if (nw !== w || nh !== h) { cuts.push("Cut to " + nw + "x" + nh + " so it fits in memory."); w = nw; h = nh; }
    }
    var rawOps = Array.isArray(scene.ops) ? scene.ops : [];
    var ops = rawOps.slice(0, MAX_OPS);
    var dropped = rawOps.slice(MAX_OPS), dropNames = [];
    dropped.forEach(function (o) { var n = String((o && o.op) || "unnamed"); if (dropNames.indexOf(n) < 0) dropNames.push(n); });
    var bg = rgb(scene.bg) || [12, 12, 14];
    if (!ops.length && !audio && !photo) return { ok: false, why: "The scene names nothing to paint." };
    var skipped = [], frames = [], i, t, letter = { how: "" };
    for (i = 0; i < framesN; i++) { t = framesN === 1 ? 0 : i / (framesN - 1); frames.push(png(paint(scene, w, h, bg, ops, t, i === 0 ? skipped : [], letter), w, h)); }
    if (!ops.length && audio && !photo) {
      var tone = u8(w * h * 4); fill(tone, bg); wave(tone, w, h, Number(audio.tracks[0].hz) || 440, rgb(audio.tracks[0].fill) || [224, 138, 60]);
      frames = [png(tone, w, h)];
    }
    var sound = audio ? wav(audio) : null;
    var names = [];
    ops.forEach(function (o) { if (o && OPS[o.op] && names.indexOf(o.op) < 0) names.push(o.op); });
    var note = "Painted here" + (names.length ? ": " + names.join(", ") : "") + ".";
    if (skipped.length) note += " Skipped: " + skipped.filter(function (s, k) { return skipped.indexOf(s) === k; }).join(", ") + ".";
    if (sound) note += " A WAV was written.";
    if (dropNames.length) note += " Cut to " + MAX_OPS + " marks. Not drawn: " + dropNames.join(", ") + ".";
    cuts.forEach(function (c) { note += " " + c; });
    if (letter.how === "canvas") note += " Letters were drawn with the page canvas, in the theme's font.";
    if (letter.how === "fallback") note += " Letters were drawn with the built-in capitals (no page canvas).";
    if (photo) note += " The photograph is underneath.";
    var code = "/* scene " + w + "x" + h + (framesN > 1 ? ", " + framesN + " frames" : "") + (sound ? ", " + sound.hz + " Hz wav" : "") + " */\n" + JSON.stringify(scene);
    return { ok: true, w: w, h: h, fps: clamp(scene.fps, 0, 30, 0), png: frames[0], frames: frames, svg: svgOf(scene, w, h, bg, ops), wav: sound ? sound.b64 : "", hz: sound ? sound.hz : 0, code: code, note: note, why: "" };
  }
  function bytesOf(b64) {
    var s = W.atob(String(b64 || "")), a = u8(s.length), i;
    for (i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255;
    return a;
  }
  function underlay(px, w, h, photo) {
    var raw, pw = photo.w | 0, ph = photo.h | 0, y, x, sx, sy, o, p;
    try { raw = bytesOf(photo.rgba); } catch (e) { return; }
    if (!pw || !ph || raw.length < pw * ph * 4) return;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      sx = Math.min(pw - 1, (x * pw / w) | 0); sy = Math.min(ph - 1, (y * ph / h) | 0); o = (sy * pw + sx) * 4; p = (y * w + x) * 4;
      px[p] = raw[o]; px[p + 1] = raw[o + 1]; px[p + 2] = raw[o + 2]; px[p + 3] = 255;
    }
  }
  function asBytes(b) {
    if (b && b.length != null && typeof b !== "string") return b;
    b = String(b || ""); var a = u8(b.length), i; for (i = 0; i < b.length; i++) a[i] = b.charCodeAt(i) & 255; return a;
  }
  function u32(b, i) { return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0; }
  function four(b, i) { return String.fromCharCode(b[i] || 0, b[i + 1] || 0, b[i + 2] || 0, b[i + 3] || 0); }
  function walk(b, from, to, hit) {
    var i = from;
    while (i + 8 <= to) {
      var n = u32(b, i), typ = four(b, i + 4);
      if (n < 8 || i + n > to) break;
      hit(typ, i + 8, i + n);
      if (typ === "moov" || typ === "trak" || typ === "mdia" || typ === "minf" || typ === "stbl") walk(b, i + 8, i + n, hit);
      i += n;
    }
  }
  function objScene(text) {
    var verts = [], faces = [], i, p, ix, k;
    String(text || "").split(/\n/).forEach(function (line) {
      p = line.trim().split(/\s+/);
      if (p[0] === "v" && p.length >= 4) verts.push([Number(p[1]), Number(p[2]), Number(p[3])]);
      if (p[0] === "f" && p.length >= 4 && faces.length < 400) {
        ix = p.slice(1, 8).map(function (t) { return (parseInt(t, 10) || 1) - 1; });
        for (k = 1; k + 1 < ix.length; k++) faces.push([ix[0], ix[k], ix[k + 1]]);
      }
    });
    if (verts.length < 3 || !faces.length) return { ok: false, kind: "mesh", why: "The OBJ has no mesh." };
    return { ok: true, kind: "mesh", scene: { w: 160, h: 160, bg: [12, 12, 14], ops: [{ op: "mesh", verts: verts.slice(0, 800), faces: faces, fill: [224, 138, 60] }] } };
  }
  function openFile(name, bytes) {
    var b = asBytes(bytes), nm = String(name || "").toLowerCase();
    if (nm.endsWith(".blend") || four(b, 0) === "BLEN") return { ok: false, kind: "blend", why: "A Blender file is not read. Export Wavefront (.obj) and open that. The mesh is painted here." };
    if (nm.endsWith(".obj") || (b[0] === 118 && b[1] === 32)) return objScene(Array.prototype.map.call(b, function (c) { return String.fromCharCode(c); }).join(""));
    if (four(b, 0) === "RIFF" && four(b, 8) === "WAVE") {
      var rate = 22050, channels = 1, data = 0, i = 12;
      while (i + 8 <= b.length) {
        var typ = four(b, i), n = b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24);
        if (typ === "fmt " && i + 16 < b.length) { channels = b[i + 10] | (b[i + 11] << 8); rate = b[i + 12] | (b[i + 13] << 8) | (b[i + 14] << 16) | (b[i + 15] << 24); }
        if (typ === "data") data = n;
        if (n < 0) break; i += 8 + n + (n & 1);
      }
      var sec = rate && channels ? data / (rate * channels * 2) : 0;
      return { ok: true, kind: "audio", seconds: sec, hz: rate, wav: b64(b) };
    }
    if (four(b, 4) === "ftyp") {
      var scale = 0, dur = 0, sound = false, picture = false;
      walk(b, 0, b.length, function (typ, a, z) {
        if (typ === "mvhd" && z - a >= 20) {
          var ver = b[a];
          if (ver === 0) { scale = u32(b, a + 12); dur = u32(b, a + 16); }
          else if (z - a >= 32) { scale = u32(b, a + 20); dur = u32(b, a + 28); }
        }
        if (typ === "hdlr" && z - a >= 12) { var h = four(b, a + 8); if (h === "soun") sound = true; if (h === "vide") picture = true; }
      });
      return { ok: true, kind: "video", seconds: scale ? dur / scale : 0, sound: sound, picture: picture, why: picture ? "" : "The file is a movie container. This page plays it. It does not decode the pictures itself." };
    }
    if (/\.(png|jpe?g|webp|gif)$/.test(nm)) return { ok: true, kind: "photo", why: "The page reads the photograph." };
    return { ok: false, kind: "", why: "This file is not a photograph, a movie, a WAV or an OBJ mesh." };
  }
  /* the bytes zlibPacked or zlibStore wrote, read back: stored blocks and fixed codes, nothing else (null) */
  function unpack(z, need) {
    var raw = u8(need), r = 0, p = 2, acc = 0, have = 0;
    function bits(n) { while (have < n) { if (p >= z.length) throw new Error("short"); acc |= z[p++] << have; have += 8; } var v = acc & ((1 << n) - 1); acc >>>= n; have -= n; return v; }
    function code(n) { return rev(bits(n), n); }
    function lit() { var c = code(7); if (c < 24) return 256 + c; c = (c << 1) | bits(1); if (c >= 0x30 && c < 0xc0) return c - 0x30; if (c >= 0xc0 && c < 0xc8) return c - 0xc0 + 280; return ((c << 1) | bits(1)) - 0x190 + 144; }
    for (var last = 0; !last;) {
      last = bits(1); var type = bits(2), i, s;
      if (type === 0) {
        acc = 0; have = 0; var len = z[p] | (z[p + 1] << 8), not = z[p + 2] | (z[p + 3] << 8);
        if (((len ^ not) & 0xffff) !== 0xffff || p + 4 + len > z.length || r + len > need) return null;
        raw.set(z.subarray(p + 4, p + 4 + len), r); r += len; p += 4 + len;
      } else if (type === 1) {
        while ((s = lit()) !== 256) {
          if (s < 256) { if (r >= need) return null; raw[r++] = s; continue; }
          var ex = s < 265 || s === 285 ? 0 : (s - 261) >> 2, m = s === 285 ? 258 : s < 265 ? s - 254 : 3 + ((4 + ((s - 265) & 3)) << ex) + bits(ex);
          var d = code(5), dx = d < 4 ? 0 : (d - 2) >> 1, back = d < 4 ? d + 1 : 1 + ((2 + (d & 1)) << dx) + bits(dx);
          if (back > r || r + m > need) return null;
          for (i = 0; i < m; i++, r++) raw[r] = raw[r - back];
        }
      } else return null;
    }
    return r === need ? raw : null;
  }
  /* decode an RGBA PNG produced by png() into { px, w, h } */
  function decodePng(b64Str) {
    try {
      var b = bytesOf(b64Str);
      if (b.length < 33 || b[0] !== 137 || b[1] !== 80 || b[2] !== 78 || b[3] !== 71 || b[4] !== 13 || b[5] !== 10 || b[6] !== 26 || b[7] !== 10) return null;
      var w = 0, h = 0, idats = [], idatLen = 0, at = 8;
      while (at + 12 <= b.length) {
        var n = u32(b, at), typ = four(b, at + 4), d0 = at + 8, d1 = d0 + n;
        if (d1 + 4 > b.length) return null;
        if (typ === "IHDR") {
          if (n < 13 || b[d0 + 8] !== 8 || b[d0 + 9] !== 6) return null;
          w = u32(b, d0); h = u32(b, d0 + 4);
        } else if (typ === "IDAT") {
          idats.push(b.subarray(d0, d1)); idatLen += n;
        } else if (typ === "IEND") break;
        at = d1 + 4;
      }
      if (!w || !h || idatLen < 7) return null;
      var z = u8(idatLen), zAt = 0, k;
      for (k = 0; k < idats.length; k++) { z.set(idats[k], zAt); zAt += idats[k].length; }
      if ((z[0] & 15) !== 8) return null;
      var raw = unpack(z, (w * 4 + 1) * h);
      if (!raw) return null;
      var px = u8(w * h * 4), row, rowBytes = w * 4;
      for (row = 0; row < h; row++) {
        var src = row * (rowBytes + 1);
        if (raw[src] !== 0) return null;
        px.set(raw.subarray(src + 1, src + 1 + rowBytes), row * rowBytes);
      }
      return { px: px, w: w, h: h };
    } catch (e) { return null; }
  }
  function pixelsForCheck(scene, result) {
    var img = null;
    if (result && typeof result.png === "string") img = decodePng(result.png);
    if (!img && result && Array.isArray(result.frames) && typeof result.frames[0] === "string") img = decodePng(result.frames[0]);
    if (!img && result && result.pixels && result.w > 0 && result.h > 0) img = { px: result.pixels, w: result.w, h: result.h };
    if (!img && scene && typeof scene === "object") {
      var w = clamp(scene.w, 8, 2048, 96), h = clamp(scene.h, 8, 2048, 96);
      var bg = rgb(scene.bg) || [12, 12, 14], ops = Array.isArray(scene.ops) ? scene.ops.slice(0, MAX_OPS) : [];
      img = { px: paint(scene, w, h, bg, ops, 0, [], { how: "" }), w: w, h: h };
    }
    return img;
  }
  function normText(s) {
    return String(s || "").toLowerCase()
      .replace(/[čć]/g, "c").replace(/ž/g, "z").replace(/š/g, "s").replace(/đ/g, "d");
  }
  function rgbToHsv(r, g, b) {
    var rn = r / 255, gn = g / 255, bn = b / 255;
    var max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
    var h = 0, s = max === 0 ? 0 : d / max, v = max;
    if (d !== 0) {
      if (max === rn) h = 60 * (((gn - bn) / d) % 6);
      else if (max === gn) h = 60 * ((bn - rn) / d + 2);
      else h = 60 * ((rn - gn) / d + 4);
      if (h < 0) h += 360;
    }
    return [h, s, v];
  }
  function matchColour(name, r, g, b) {
    var hsv = rgbToHsv(r, g, b), h = hsv[0], s = hsv[1], v = hsv[2];
    if (name === "black") return v < 0.16;
    if (name === "white") return s < 0.14 && v >= 0.85;
    if (name === "gray") return s < 0.16 && v >= 0.16 && v < 0.85;
    if (name === "red") return (h < 16 || h >= 342) && s >= 0.30 && v >= 0.18;
    if (name === "brown") return h >= 12 && h < 42 && s >= 0.20 && v >= 0.12 && v < 0.62;
    if (name === "orange") return h >= 15 && h < 42 && s >= 0.30 && v >= 0.55;
    if (name === "copper") return h >= 14 && h < 42 && s >= 0.30 && v >= 0.35;
    if (name === "yellow") return h >= 42 && h < 72 && s >= 0.25 && v >= 0.40;
    if (name === "green") return h >= 72 && h < 168 && s >= 0.20 && v >= 0.16;
    if (name === "blue") return h >= 168 && h < 258 && s >= 0.20 && v >= 0.16;
    if (name === "purple") return h >= 258 && h < 312 && s >= 0.20 && v >= 0.16;
    if (name === "pink") return ((h >= 300 && h < 345) || ((h >= 345 || h < 16) && s < 0.58 && v >= 0.72)) && s >= 0.16 && v >= 0.45;
    return false;
  }
  function hasPaintedColour(img, bg, includeBg, name) {
    if (!img || !img.px) return false;
    var px = img.px, i;
    for (i = 0; i + 3 < px.length; i += 4) {
      if (!px[i + 3]) continue;
      var r = px[i], g = px[i + 1], b = px[i + 2];
      if (!includeBg && bg && r === bg[0] && g === bg[1] && b === bg[2]) continue;
      if (matchColour(name, r, g, b)) return true;
    }
    return false;
  }
  var COLOUR_WORDS = [
    ["red", /\b(red|crven[a-z]*)\b/],
    ["green", /\b(green|zelen[a-z]*)\b/],
    ["blue", /\b(blue|plav[a-z]*|modr[a-z]*)\b/],
    ["yellow", /\b(yellow|zut[a-z]*)\b/],
    ["white", /\b(white|bijel[a-z]*)\b/],
    ["black", /\b(black|crn[a-z]*)\b/],
    ["orange", /\b(orange|narancast[a-z]*)\b/],
    ["copper", /\b(copper|bakren[a-z]*)\b/],
    ["purple", /\b(purple|violet|ljubicast[a-z]*)\b/],
    ["pink", /\b(pink|ruzicast[a-z]*|roz[aeiou][a-z]*)\b/],
    ["brown", /\b(brown|smed[a-z]*)\b/],
    ["gray", /\b(gr[ae]y|siv(?:i|a|o|e|u|og|om|im|ih)?)\b/]
  ];
  var COUNT_WORDS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    jedan: 1, jedna: 1, jedno: 1, jednog: 1, jednu: 1,
    dva: 2, dvije: 2, dvoje: 2, tri: 3, troje: 3, cetiri: 4, cetvero: 4,
    pet: 5, sest: 6, sedam: 7, osam: 8, devet: 9, deset: 10
  };
  var SHAPE_WORDS = [
    ["round", /^(circles?|dis[ck]s?|balls?|spheres?|dots?|ovals?|krug(?:a|u|om|ovi|ova|ove|ovima)?|kruzic[a-z]*|lopt[a-z]*|kugl[a-z]*)$/],
    ["rect", /^(squares?|rect(?:angle)?s?|box(?:es)?|kvadrat[a-z]*|pravokutnik[a-z]*|kutij[a-z]*)$/],
    ["cube", /^(cubes?|kock[a-z]*)$/],
    ["triangle", /^(triangles?|trokut[a-z]*)$/],
    ["star", /^(stars?|zvijezd[a-z]*)$/],
    ["line", /^(lines?|linij[a-z]*|crt(?:a|e|u|i|om|ama))$/]
  ];
  function shapeFamilyOfToken(tok) {
    var i;
    for (i = 0; i < SHAPE_WORDS.length; i++) if (SHAPE_WORDS[i][1].test(tok)) return SHAPE_WORDS[i][0];
    return "";
  }
  function askedShapes(tn) {
    var toks = tn.match(/[a-z0-9]+/g) || [], need = {}, used = {}, i, k;
    for (i = 0; i < toks.length; i++) {
      var fam = shapeFamilyOfToken(toks[i]);
      if (!fam) continue;
      var n = 1;
      for (k = i - 1; k >= Math.max(0, i - 3); k--) {
        var w = toks[k];
        if (used[k] || shapeFamilyOfToken(w) || /^(and|i|or|ili|with|sa|s)$/.test(w)) break;
        if (COUNT_WORDS[w] != null) { n = COUNT_WORDS[w]; used[k] = 1; break; }
        if (/^\d+$/.test(w)) {
          var nxt = toks[k + 1] || "", v = Number(w);
          if (!/^(px|hz|frames?|s|sec|ms|deg|x)$/.test(nxt) && v >= 1 && v <= 100) { n = v; used[k] = 1; break; }
        }
      }
      need[fam] = (need[fam] || 0) + n;
    }
    return need;
  }
  function opVisible(o, w, h) {
    if (!o || !OPS[o.op]) return false;
    var col = rgb(o.fill || o.colour || o.stroke);
    if (!col) return false;
    if (o.op === "disc") {
      var cx = num(o.x, 0), cy = num(o.y, 0), r = num(o.r, 0);
      if (cx == null || cy == null || r == null) return false;
      r = Math.abs(r);
      return r > 0 && cx + r >= 0 && cx - r < w && cy + r >= 0 && cy - r < h;
    }
    if (o.op === "rect") {
      var x = num(o.x, 0), y = num(o.y, 0), rw = num(o.w, 0), rh = num(o.h, 0);
      if (x == null || y == null || rw == null || rh == null) return false;
      rw = Math.abs(rw); rh = Math.abs(rh);
      return rw > 0 && rh > 0 && x + rw > 0 && x < w && y + rh > 0 && y < h;
    }
    if (o.op === "line") {
      var x0 = num(o.x, 0), y0 = num(o.y, 0), x1 = num(o.x2, 0), y1 = num(o.y2, 0);
      if (x0 == null || y0 == null || x1 == null || y1 == null) return false;
      return Math.max(x0, x1) >= 0 && Math.min(x0, x1) < w && Math.max(y0, y1) >= 0 && Math.min(y0, y1) < h;
    }
    if (o.op === "poly") {
      var pts = o.pts || [], minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, j, cnt = 0;
      for (j = 0; j < pts.length && j < 12; j++) {
        var px0 = num(pts[j][0], 0), py0 = num(pts[j][1], 0);
        if (px0 == null || py0 == null) return false;
        if (px0 < minX) minX = px0; if (px0 > maxX) maxX = px0;
        if (py0 < minY) minY = py0; if (py0 > maxY) maxY = py0;
        cnt++;
      }
      return cnt >= 3 && maxX >= 0 && minX < w && maxY >= 0 && minY < h;
    }
    if (o.op === "box3d") return true;
    if (o.op === "mesh") return Array.isArray(o.verts) && o.verts.length >= 3 && Array.isArray(o.faces) && o.faces.length >= 1;
    return false;
  }
  function countVisibleFamily(ops, w, h, fam) {
    var n = 0, i;
    for (i = 0; i < ops.length; i++) {
      var o = ops[i];
      if (!opVisible(o, w, h)) continue;
      if (fam === "round" && o.op === "disc") n++;
      else if (fam === "rect" && (o.op === "rect" || o.op === "box3d")) n++;
      else if (fam === "cube" && (o.op === "box3d" || o.op === "mesh")) n++;
      else if ((fam === "triangle" || fam === "star") && o.op === "poly") n++;
      else if (fam === "line" && o.op === "line") n++;
    }
    return n;
  }
  /* check the painted result against the task's own words, no model. checked names what the task let it look at: with an empty
     list nothing was compared, and ok only says that nothing was found wrong */
  function checkAgainst(task, scene, result) {
    var t = String(task || "").toLowerCase(), tn = normText(task), why = [], checked = [];
    var img = pixelsForCheck(scene, result);
    var w = img ? img.w : clamp(scene && scene.w, 8, 2048, 96);
    var h = img ? img.h : clamp(scene && scene.h, 8, 2048, 96);
    var bg = rgb(scene && scene.bg) || [12, 12, 14];
    var includeBg = /\b(background|pozadin[a-z]*)\b/.test(tn);
    var ci;
    for (ci = 0; ci < COLOUR_WORDS.length; ci++) {
      var cname = COLOUR_WORDS[ci][0];
      if (!COLOUR_WORDS[ci][1].test(tn)) continue;
      checked.push("colour " + cname);
      if (!hasPaintedColour(img, bg, includeBg, cname)) why.push("colour " + cname + " is named but not painted");
    }
    var need = askedShapes(tn), ops = (scene && Array.isArray(scene.ops)) ? scene.ops.slice(0, MAX_OPS) : [];
    Object.keys(need).forEach(function (fam) {
      var have = countVisibleFamily(ops, w, h, fam);
      checked.push(need[fam] + " " + fam);
      if (have < need[fam]) why.push("task names " + need[fam] + " " + fam + " shapes, scene has " + have);
    });
    var hzM = t.match(/(?<!\d)(\d+)\s*hz/);
    if (hzM && result && result.hz) checked.push(hzM[1] + " Hz");
    if (hzM && result && result.hz && Math.abs(result.hz - Number(hzM[1])) > 5) why.push("tone " + hzM[1] + " Hz, WAV is " + result.hz);
    var frM = t.match(/(?<!\d)(\d+)\s*frames?/);
    if (frM && result && result.frames) checked.push(frM[1] + " frames");
    if (frM && result && result.frames && result.frames.length < Number(frM[1])) why.push("asked " + frM[1] + " frames, got " + result.frames.length);
    return why.length ? { ok: false, why: why.join("; "), checked: checked } : { ok: true, checked: checked };
  }
  W.MeridianRender = { sceneOf: sceneOf, render: render, checkAgainst: checkAgainst, openFile: openFile, maxOps: MAX_OPS, budget: BUDGET, maxEdge: 2048 };
})(typeof window === "undefined" ? globalThis : window);
