/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

/* 3.0.37 a CPU mask (0x3C0) as cores (6-9); settings saved before 3.0.37 move into the merged options once */
function maskCores(mask) {
  let n = parseInt(String(mask || "").replace(/^0x/i, ""), 16); if (!n) return "";
  const on = []; for (let c = 0; n; c++, n = Math.floor(n / 2)) if (n & 1) on.push(c);
  const r = []; on.forEach(function (c) { const l = r[r.length - 1]; if (l && l[1] === c - 1) l[1] = c; else r.push([c, c]); });
  return r.map(function (x) { return x[0] === x[1] ? String(x[0]) : x[0] + "-" + x[1]; }).join(",");
}
