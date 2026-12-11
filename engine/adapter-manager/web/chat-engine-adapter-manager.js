/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* 3.0.00: an uploader's prefix is dropped too (an <org>_ before the model name marks the same base as the file without it),
   so the same adapters load whichever copy of the base is picked */
/* 3.0.00: an "-MTP" in the name (the same base with its multi-token-prediction head kept) is the same base too */

let adSwapAt = 0;

function adapterSwapLater(m, slot) {
  if (Date.now() - adSwapAt < 15000) return;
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
