/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

/* 3.0.00: an uploader's prefix is dropped too (an <org>_ before the model name marks the same base as the file without it),
   so the same adapters load whichever copy of the base is picked */
/* 3.0.00: an "-MTP" in the name (the same base with its multi-token-prediction head kept) is the same base too */
function adapterBaseKey(file) { return String(file || "").replace(/^.*\//, "").replace(/\.gguf$/i, "").replace(/[-_.](i?q\d[\w]*|f16|bf16|f32)$/i, "").toLowerCase().replace(/^[a-z0-9-]+_(?=[a-z])/, "").replace(/[-_.]mtp$/, ""); }
/* the base part of an adapter file: <base>.<slot>.lora.gguf -> <base> */
function adapterOwner(file) { return String(file || "").replace(/^.*\//, "").replace(/\.[a-z][a-z-]*\.lora\.gguf$/i, ""); }
/* the adapters found by the last full scan for this base, in a fixed order (the order the server gets them) */
function meshAdapters(m) {
  const key = adapterBaseKey(m && m.file); if (!key) return [];
  return (X.mesh.adapters || []).filter(function (a) { return a.file && adapterBaseKey(a.base || adapterOwner(a.file)) === key; })
    .sort(function (a, b) { return a.file < b.file ? -1 : 1; });
}
function adapterRecency() {
  const r = Object.assign({}, X.mesh.adUse || {});
  try { (window.MeridianBus ? MeridianBus.inbox("evr.adapter") : []).forEach(function (e) { const d = e && e.data; if (d && d.slot && (d.kind === "used" || d.kind === "missing" || d.kind === "pass" || d.kind === "fail")) r[d.slot] = Math.max(r[d.slot] || 0, Number(d.at || e.at) || 0); }); } catch (e) { }
  return r;
}
function meshAdapterSet(m) {
  const all = meshAdapters(m); if (all.length <= ADAPTER_MAX) return all;
  const rec = adapterRecency(), pin = m && m.adPin ? m.adPin : "";
  const rank = function (a) { return a.slot === pin ? 3e15 : a.slot === "chat" ? 2e15 : (rec[a.slot] || 0); };
  return all.slice().sort(function (a, b) { return rank(b) - rank(a); }).slice(0, ADAPTER_MAX).sort(function (a, b) { return a.file < b.file ? -1 : 1; });
}
function adapterSwapLater(m, slot) {
  if (Date.now() - adSwapAt < 120000) return;
  adSwapAt = Date.now();
  const go = function (tries) {
    if (X.mesh.loaded !== m.id || (m.loraIds && Object.keys(m.loraIds).some(function (f) { return adapterOwner(f) && f.indexOf("." + slot + ".lora.gguf") > 0; }))) return;
    if (busy || !termuxFree()) { if (tries < 20) setTimeout(function () { go(tries + 1); }, 15000); return; }
    m.adPin = slot; toast("Loading the " + slot + " adapter (the least used one goes out)…");
    meshLoad(m).then(function (r) { m.adPin = ""; saveX(); if (!r.ok) toast("The " + slot + " adapter did not load: " + String(r.msg || "").split("\n")[0].slice(0, 120)); });
  };
  setTimeout(function () { go(0); }, 8000);
}
/* the "lora" field for one request: the role's adapter at scale 1, the others 0; null = the plain base */
function loraFor(m, role) {
  /* llama-server keeps every loaded adapter at scale 1 for a request without "lora" (the init flag does not hold on
     this build), so with adapters loaded a request always names all of them: the one for the role at 1, the rest 0 */
  if (!m) return null;
  const a = role ? meshAdapters(m).find(function (x) { return x.slot === role; }) : null;
  if (a) { X.mesh.adUse = X.mesh.adUse || {}; X.mesh.adUse[role] = Date.now(); }
  if (!m.loraIds) return null;   /* the server runs without adapters (none for this base, or they did not load): no swap loop */
  const on = a && m.loraIds[a.file] != null ? a.file : "";
  if (a && !on) adapterSwapLater(m, role);
  return Object.keys(m.loraIds).map(function (f) { return { id: m.loraIds[f], scale: f === on ? 1 : 0 }; });
}
