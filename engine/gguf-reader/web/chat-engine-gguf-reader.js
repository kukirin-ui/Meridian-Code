/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* ---------- what the models engine is busy with; its stations ask here before they start something ----------
   fitUi: a file's details being read or a fit being tested (busy names it, msg is its line); benchBusy: the model a speed test
   measures (llama-bench needs the whole phone, one at a time); autoSizing: the sizes of new files being read, one by one */
let fitUi = { ctk: "", busy: "", msg: "" }, benchBusy = "", autoSizing = false;
/* why a tap has to wait, in words, or "": Termux itself runs many commands at once, so only what would spoil the other work waits.
     "start"  a model start or a build: one at a time, and not under a speed test
     "short"  a command or a question to a port: only not under a speed test, whose numbers it would change
   Stopping a port never waits. */
function mustWait(kind) {
  const m = benchBusy ? meshModels().find(function (x) { return x.id === benchBusy; }) : null;
  if (benchBusy) return "The speed of " + (m ? m.name : "a model") + " is being measured. Try again when that is done, or stop the test.";
  if (kind !== "start") return "";
  return meshBusy() || meshStarting() || (fitUi.busy ? "A fit test is running. Try again when that is done." : "");
}
/* is the phone free for a short job of the ports: nothing answers, starts, stops, is measured or read right now */
function termuxFree() {
  var g = typeof globalThis !== "undefined" ? globalThis : window;
  var starting = g.meshStarting && g.meshStarting();
  var dropping = g.meshBusy && g.meshBusy();
  return !busy && !roleBusy && !starting && !dropping && !benchBusy && !autoSizing && !(typeof fitUi === "object" && fitUi.busy);
}

/* size in billions of parameters: from the name ("1.7B", "1_7b", "E4B", "70B"), else from the file size (Q4 ≈ 0.62 GB per 1B) */

/* parameters in billions: the size label inside the file, else counted from its shapes, else from the file size and quant */
var BPW = [[/IQ1_S/i, 1.6], [/IQ1_M/i, 1.8], [/IQ2_XXS/i, 2.1], [/IQ2_XS/i, 2.3], [/IQ2_S|IQ2_M/i, 2.6], [/Q2_K/i, 3.0], [/IQ3_XXS/i, 3.1], [/IQ3_XS|IQ3_S|IQ3_M/i, 3.5], [/Q3_K_S/i, 3.5], [/Q3_K_M/i, 3.9], [/Q3_K_L/i, 4.3], [/IQ4_XS/i, 4.3], [/IQ4_NL|Q4_0/i, 4.55], [/Q4_K_S|Q4_1/i, 4.6], [/Q4_K_M/i, 4.9], [/Q5_0|Q5_K_S/i, 5.55], [/Q5_K_M|Q5_1/i, 5.7], [/Q6_K/i, 6.6], [/Q8_0/i, 8.5], [/BF16|F16|FP16/i, 16], [/F32/i, 32]];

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
/* the one read of a model file's header through Termux: its size and the first HEAD bytes (engine/gguf-reader Gguf.HEAD_BYTES:
   the numbers come before the tokenizer) -> Promise<{ ok, missing, bytes, meta }>; m.bytes, m.meta and m.missing are set */
const GGUF_HEAD = 49152;
function ggufRead(m, polls) {
  return MeridianEngines.script('F=' + sq(meshPath(m.file)) + '\n[ -f "$F" ] || { echo MISSING; exit 3; }\necho "SIZE $(stat -c %s "$F")"\necho -n "B64 "; head -c ' + GGUF_HEAD + ' "$F" | base64 | tr -d "\\n"; echo', (polls || 120) / 2, { from: "models" }).then(function (r) {
    const o = String(r.out || "");
    if (/MISSING/.test(o)) { m.missing = true; saveX(); return { ok: false, missing: true }; }
    if (!r.ok) return { ok: false };
    const sz = (o.match(/SIZE (\d+)/) || [])[1]; if (sz) m.bytes = Number(sz);
    const meta = ggufMeta((o.match(/B64 ([A-Za-z0-9+\/=]+)/) || [])[1]); if (meta) m.meta = meta;
    saveX();
    return { ok: true, bytes: m.bytes, meta: meta };
  });
}
function fitReadMeta(m) {
  if (busy || fitUi.busy) { toast("Wait for the current job"); return; }
  fitUi.busy = "meta"; fitUi.msg = "Reading " + m.name + "…"; paint();
  ggufRead(m).then(function (r) {
    fitUi.busy = "";
    if (r.missing) fitUi.msg = m.name + ": file not found.";
    else if (r.meta) fitUi.msg = m.name + ": " + r.meta.layers + " layers, " + r.meta.nKv + " KV heads.";
    else fitUi.msg = m.name + ": could not read the details; the estimate uses its size.";
    paint();
  });
}
