/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

/* size in billions of parameters: from the name ("1.7B", "1_7b", "E4B", "70B"), else from the file size (Q4 ≈ 0.62 GB per 1B) */
function paramsOf(m) {
  if (m.params) return Number(m.params);
  if (m.meta) { const e = paramsFromMeta(m.meta, m); if (e) return e.p; }
  const txt = String((m.name || "") + " " + String(m.file || "").replace(/^.*\//, ""));
  const g = txt.match(/(?:^|[^a-z0-9])e?(\d+(?:[._]\d+)?)\s*b(?![a-z0-9])/i);
  if (g) return Number(g[1].replace("_", "."));
  if (m.bytes) return Math.max(0.1, Math.round(m.bytes / 0.62e9 * 10) / 10);
  return 4;
}
/* GGUF header: architecture numbers that set the KV cache size */
function ggufMeta(b64) {
  let bin; try { bin = atob(String(b64 || "").replace(/[^A-Za-z0-9+\/=]/g, "")); } catch (e) { return null; }
  const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const dv = new DataView(u.buffer); let o = 0; const meta = {}; let curKey = "";
  const r64 = function () { const lo = dv.getUint32(o, true), hi = dv.getUint32(o + 4, true); o += 8; return hi * 4294967296 + lo; };
  const rstr = function () { const n = r64(); const s2 = new TextDecoder().decode(u.subarray(o, o + n)); o += n; return s2; };
  const SZ = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
  const rval = function (t) {
    switch (t) {
      case 0: return dv.getUint8(o++); case 1: return dv.getInt8(o++);
      case 2: o += 2; return dv.getUint16(o - 2, true); case 3: o += 2; return dv.getInt16(o - 2, true);
      case 4: o += 4; return dv.getUint32(o - 4, true); case 5: o += 4; return dv.getInt32(o - 4, true);
      case 6: o += 4; return dv.getFloat32(o - 4, true); case 7: return !!dv.getUint8(o++);
      case 8: return rstr();
      case 9: { const et = dv.getUint32(o, true); o += 4; const n = r64(); meta[curKey + "#n"] = n; if (et === 8) { for (let k = 0; k < n; k++) rstr(); } else o += n * (SZ[et] || 0); return null; }
      case 10: return r64(); case 11: return r64(); case 12: o += 8; return dv.getFloat64(o - 8, true);
    }
    throw new Error("type");
  };
  try {
    if (dv.getUint32(0, true) !== 0x46554747) return null;
    o = 8; r64(); const kv = r64();
    for (let k = 0; k < kv; k++) { const key = rstr(); curKey = key; const t = dv.getUint32(o, true); o += 4; const v = rval(t); if (v !== null) meta[key] = v; }
  } catch (e) { /* the read stopped inside the tokenizer: the numbers we need come before it */ }
  const arch = meta["general.architecture"]; if (!arch) return null;
  const g = function (k) { return meta[arch + "." + k]; };
  const nHead = Number(g("attention.head_count")) || 0, nEmb = Number(g("embedding_length")) || 0;
  return { arch: arch, layers: Number(g("block_count")) || 0, nEmb: nEmb, nHead: nHead, nKv: Number(g("attention.head_count_kv")) || nHead,
    kDim: Number(g("attention.key_length")) || (nHead ? nEmb / nHead : 0), vDim: Number(g("attention.value_length")) || (nHead ? nEmb / nHead : 0), trainCtx: Number(g("context_length")) || 0,
    sizeLabel: String(meta["general.size_label"] || ""), ffn: Number(g("feed_forward_length")) || 0, experts: Number(g("expert_count")) || 0, expertsUsed: Number(g("expert_used_count")) || 0, expFfn: Number(g("expert_feed_forward_length")) || 0,
    vocab: Number(meta["tokenizer.ggml.tokens#n"]) || 0, fname: String(meta["general.name"] || ""),
    /* 3.0.00 (v 2): hybrid models keep a KV cache only on every Nth layer and a fixed recurrent state on the rest;
       nextn = the MTP head (multi-token prediction) the file carries, 0 = none */
    v: 2, fullAttn: Number(g("full_attention_interval")) || 0, nextn: Number(g("nextn_predict_layers")) || 0,
    ssmConv: Number(g("ssm.conv_kernel")) || 0, ssmState: Number(g("ssm.state_size")) || 0, ssmGroups: Number(g("ssm.group_count")) || 0,
    ssmInner: Number(g("ssm.inner_size")) || 0, ssmRank: Number(g("ssm.time_step_rank")) || 0 };
}
function bpwOf(name) { for (let i = 0; i < BPW.length; i++) if (BPW[i][0].test(name)) return BPW[i][1]; return 4.9; }
function paramsFromMeta(meta, m) {
  if (meta) {
    const sl = String(meta.sizeLabel || "").match(/^(?:(\d+)x)?(\d+(?:\.\d+)?)\s*([BMK])/i);
    if (sl) { const v = Number(sl[2]) * ({ B: 1, M: .001, K: .000001 }[sl[3].toUpperCase()]) * (sl[1] ? Number(sl[1]) : 1); if (v > 0) return { p: v, src: "from the file" }; }
    if (meta.layers && meta.nEmb) {
      const d = meta.nEmb, hd = meta.kDim || d / Math.max(1, meta.nHead), q = meta.nHead * hd, kv = meta.nKv * hd, ffn = meta.ffn || d * 4;
      const per = d * q * 2 + d * kv * 2 + 3 * d * ffn * Math.max(1, meta.experts || 1);
      const tot = (meta.layers * per + (meta.vocab || 32000) * d * 1.5) / 1e9;
      if (tot > .05) return { p: Math.round(tot * 10) / 10, src: "counted from the file" };
    }
  }
  if (m && m.bytes) return { p: Math.round(m.bytes * 8 / bpwOf(m.file || "") / 1e8) / 10, src: "from the file size" };
  return null;
}
function fitReadMeta(m) {
  if (busy || fitUi.busy) { toast("Wait for the current job"); return; }
  fitUi.busy = "meta"; fitUi.msg = "Reading " + m.name + "…"; paint();
  termuxRun('F=' + sq(meshPath(m.file)) + '\n[ -f "$F" ] || { echo MISSING; exit 3; }\necho "SIZE $(stat -c %s "$F")"\necho -n "B64 "; head -c 49152 "$F" | base64 | tr -d "\\n"; echo', 120).then(function (r) {
    fitUi.busy = "";
    const o = String(r.out || "");
    if (/MISSING/.test(o)) { m.missing = true; fitUi.msg = m.name + ": file not found."; saveX(); paint(); return; }
    const sz = (o.match(/SIZE (\d+)/) || [])[1]; if (sz) m.bytes = Number(sz);
    const meta = ggufMeta((o.match(/B64 ([A-Za-z0-9+\/=]+)/) || [])[1]);
    if (meta) { m.meta = meta; fitUi.msg = m.name + ": " + meta.layers + " layers, " + meta.nKv + " KV heads."; } else fitUi.msg = m.name + ": could not read the details; the estimate uses its size.";
    saveX(); paint();
  });
}
