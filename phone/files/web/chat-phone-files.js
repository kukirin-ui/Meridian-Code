/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* ---------- attachments ---------- */

let attBusy = false;
const TEXT_EXT = /\.(txt|md|markdown|json|jsonl|yaml|yml|toml|ini|cfg|conf|log|csv|tsv|xml|html?|css|js|mjs|cjs|ts|tsx|jsx|py|kt|kts|java|c|cc|cpp|h|hpp|rs|go|rb|php|sh|bash|zsh|fish|sql|gradle|properties|swift|dart|lua|r|m|cs|vue|svelte|env|gitignore|dockerfile|makefile|cmake|bat|ps1|smali|aidl|pro)$/i;
let xattachTarget = "";

function b64ToBytes(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function looksText(u8) { const n = Math.min(u8.length, 4096); let bad = 0; for (let i = 0; i < n; i++) { const c = u8[i]; if (c === 0) return false; if (c < 9 || (c > 13 && c < 32)) bad++; } return bad < n * 0.02; }
async function inflateRaw(u8) {
  const ds = new DecompressionStream("deflate-raw");
  const out = await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(out);
}
async function readZip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error("Not a zip file");
  const count = dv.getUint16(eocd + 10, true); let off = dv.getUint32(eocd + 16, true);
  const files = []; let total = 0, skipped = 0;
  const dec = new TextDecoder("utf-8");
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(off, true) !== 0x02014b50) break;
    const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), usize = dv.getUint32(off + 24, true);
    const nlen = dv.getUint16(off + 28, true), xlen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true), loff = dv.getUint32(off + 42, true);
    const name = dec.decode(u8.subarray(off + 46, off + 46 + nlen));
    off += 46 + nlen + xlen + clen;
    if (name.endsWith("/")) continue;
    const base = name.split("/").pop();
    if (!TEXT_EXT.test(base) && !/^(dockerfile|makefile|readme|license)$/i.test(base)) { skipped++; continue; }
    if (usize > 300000 || total > 400000) { skipped++; continue; }
    const lnlen = dv.getUint16(loff + 26, true), lxlen = dv.getUint16(loff + 28, true);
    const start = loff + 30 + lnlen + lxlen; const raw = u8.subarray(start, start + csize);
    let data;
    try { data = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : null; } catch (e) { data = null; }
    if (!data || !looksText(data)) { skipped++; continue; }
    const text = dec.decode(data); total += text.length;
    files.push("--- " + name + " ---\n" + text);
  }
  return { text: files.join("\n\n"), count: files.length, skipped: skipped };
}
function shrinkImage(dataUrl, max) {
  return new Promise(function (res) {
    const img = new Image();
    img.onload = function () {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      try { res(c.toDataURL("image/jpeg", 0.85)); } catch (e) { res(dataUrl); }
    };
    img.onerror = function () { res(null); };
    img.src = dataUrl;
  });
}
/* Share → Meridian Chat (ChatShare): text lands in the message box, ready to edit; files arrive as attach-picked events.
   Share → Ask Aurora: Aurora opens with the text in her field. Nothing is sent until the owner taps Send. */
function onShared(ev) {
  /* Ask Aurora: her field; without Aurora on this page (switched off) the text still lands in Chat's message box */
  if (ev.aurora && window.MeridianAurora && typeof MeridianAurora.share === "function") { MeridianAurora.share(String(ev.text || ""), Number(ev.files) || 0); return; }
  if (ev.skipped) toast(ev.skipped + " more files were not taken: at most 10 at a time");
  const text = String(ev.text || ""), subject = String(ev.subject || "");
  const t = (subject && text.indexOf(subject) < 0 ? subject + "\n" : "") + text;
  if (!t.trim()) return;
  draft = draft ? draft + "\n" + t : t;
  const ta = document.getElementById("draft"); if (ta) ta.value = draft;
  paint(); toast("In the message box. Nothing is sent until you tap Send.");
}
async function onPicked(ev) {
  if (!ev.ok) { attBusy = false; if (ev.message && ev.message !== "cancel") toast(ev.message); paint(); return; }
  attBusy = true; paint();
  try {
    const id = uid(); const name = ev.name || "file"; const mime = String(ev.mime || ""); const size = Number(ev.size) || 0;
    let meta = { id: id, name: name, size: size, created: Date.now() };
    if (/^image\//.test(mime)) {
      const big = await shrinkImage("data:" + mime + ";base64," + ev.b64, 1600);
      if (!big) throw new Error("Could not read the image");
      meta.kind = "image"; meta.thumb = await shrinkImage(big, 220);
      await fput(id, big);
    } else {
      const u8 = b64ToBytes(ev.b64);
      if (/\.zip$/i.test(name) || /zip/.test(mime)) {
        const z = await readZip(u8);
        if (!z.count) throw new Error("No text files found in " + name + (z.skipped ? " (" + z.skipped + " binary or large files skipped)" : ""));
        meta.kind = "zip"; meta.count = z.count;
        await fput(id, "Archive " + name + " (" + z.count + " text files" + (z.skipped ? ", " + z.skipped + " skipped" : "") + "):\n\n" + z.text);
        if (z.skipped) toast(z.skipped + " binary or large files in the zip were skipped");
      } else if (looksText(u8)) {
        meta.kind = "text";
        await fput(id, "--- " + name + " ---\n" + new TextDecoder("utf-8").decode(u8).slice(0, 400000));
      } else {
        throw new Error(name + " is not text, an image or a .zip");
      }
    }
    X.files.push(meta); if (X.files.length > 200) { const old = X.files.shift(); fdel(old.id); }
    saveX();
    if (xattachTarget) { const p = X.projects.find(function (x) { return x.id === xattachTarget; }); if (p) { p.files = (p.files || []).concat(meta.id); saveX(); } xattachTarget = ""; toast("Added to project"); }
    else pendingAtt.push(meta);
  } catch (e) { toast(e.message || String(e)); }
  attBusy = false; paint();
}
function pick(kind) {
  xsheet = null; paint();
  try { MeridianPhone.pickAttach(kind); } catch (e) { toast("Update the app: file picking needs Chat v17"); }
}
