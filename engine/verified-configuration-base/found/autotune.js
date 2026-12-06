// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 49-71 (parseDetect)
  function parseDetect(out) {
    var d = { soc: "", hw: "", plat: "", maker: "", model: "", cpus: [], parts: {}, feat: "", memTotal: 0, memAvail: 0, bench: false, build: 0, bins: [], devs: [], gpu: "", tempC: 0 };
    String(out || "").split("\n").forEach(function (l) {
      var f = l.split("|");
      if (f[0] === "SOC") { d.maker = f[1] || ""; d.soc = f[2] || ""; d.hw = f[3] || ""; d.plat = f[4] || ""; d.model = f.slice(5).join("|"); }
      else if (f[0] === "CPU" && /^\d+$/.test(f[1])) d.cpus.push({ id: Number(f[1]), max: Number(f[2]) || 0, cap: Number(f[3]) || 0 });
      else if (f[0] === "PART") d.parts[f[1]] = f[2];
      else if (f[0] === "FEAT") d.feat = f.slice(1).join("|").trim();
      else if (f[0] === "MEM") { d.memTotal = Number(f[1]) || 0; d.memAvail = Number(f[2]) || 0; }
      else if (/^BENCH yes/.test(l)) d.bench = true;
      else if (f[0] === "BUILD") d.build = Number(f[1]) || 0;
      else if (f[0] === "BIN") d.bins.push(f[1]);
      else if (f[0] === "DEV") d.devs.push(f.slice(1).join("|").trim());
      else if (f[0] === "GPU") { d.gpu = f.slice(1).join("|").trim(); try { if (d.gpu) localStorage.setItem("m-gpu", d.gpu); } catch (er) { } }   /* 3.0.32 Chat's S26 set reads it (chat.js gpuName) */
      else if (f[0] === "TEMP") { var t = Number(f[1]) || 0; d.tempC = t > 1000 ? t / 1000 : t; }
    });
    d.cpus.sort(function (a, b) { return a.id - b.id; });
    d.hasVk = d.devs.some(function (x) { return /vulkan/i.test(x); });
    d.hasOcl = d.devs.some(function (x) { return /opencl/i.test(x); });
    d.hasGpu = d.hasVk || d.hasOcl;
    d.sme = /\bsme2?\b/.test(d.feat);
    return d;
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 72-77 (clusters)
  /* clusters by max clock, fastest first; each with its core ids */
  function clusters(d) {
    var by = {};
    (d.cpus || []).forEach(function (c) { if (c.max) (by[c.max] = by[c.max] || []).push(c.id); });
    return Object.keys(by).map(Number).sort(function (a, b) { return b - a; }).map(function (khz) { return { max: khz, ids: by[khz] }; });
  }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 78-78 (mask)
  function mask(ids) { var v = 0; ids.forEach(function (i) { v += Math.pow(2, i); }); return "0x" + v.toString(16).toUpperCase(); }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 79-79 (haystack)
  function haystack(d) { return [d.soc, d.hw, d.plat, d.maker, "|", d.gpu].concat(d.devs || []).join(" ").toLowerCase(); }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 80-80 (match)
  function match(d) { var L = (W.SOC_PRESETS && W.SOC_PRESETS.list) || [], h = haystack(d); for (var i = 0; i < L.length; i++) if (L[i].match.test(h)) return L[i]; return null; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 81-82 (bigCpu)
  /* the big cores' cap now (kHz) and their hardware max; Android's performance profile can hold the cap down all the time */
  function bigCpu(d) { var cl = clusters(d); return cl[0] ? cl[0].ids[cl[0].ids.length - 1] : 0; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 83-83 (capOf)
  function capOf(d) { var id = bigCpu(d), c = (d.cpus || []).filter(function (x) { return x.id === id; })[0]; return c ? { cap: c.cap, max: c.max } : { cap: 0, max: 0 }; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 85-86 (val)
  /* ---------------------------------------------------------------- the published setup as a candidate */
  function val(p) { return p ? p[0] : undefined; }

// found: clean-meridian@26d29d4 apps/chat/web/autotune.js lines 87-108 (resolve)
  function resolve(p, d) {
    var c = {}, why = [], gpuOk = d.hasGpu || !d.devs.length;
    if (!p) return { set: c, why: why, env: {} };
    var be = val(p.backend);
    if (be === "opencl") {
      if (d.hasOcl) { c.backend = "gpu"; why.push("OpenCL in this build"); }
      else { be = "cpu"; why.push("this build has no OpenCL, so the preset's CPU values apply"); }
    }
    if (be === "cpu") c.backend = "cpu";
    else if (be === "gpu" || be === "hybrid") {
      if (gpuOk) c.backend = be; else { c.backend = "cpu"; why.push("this build has no GPU backend: CPU"); }
    }
    var src = c.backend === "cpu" && p.cpu ? Object.assign({}, p, p.cpu) : p;
    if (c.backend !== "cpu" && val(p.ngl)) c.ngl = val(p.ngl);
    if (val(src.threads)) c.threads = val(src.threads);
    if (val(src.cpumask)) c.cores = maskCores(val(src.cpumask));   /* 3.0.37 one way to pin: Cores */
    if (val(p.ub) && (!p.ubUntil || (d.build && d.build < p.ubUntil))) c.ub = val(p.ub);
    if (val(p.fa) && !(c.backend === "cpu" && p.cpu)) c.fa = val(p.fa);
    if (val(p.ctk) === "f16") c.ctk = "f16";
    var env = {}; Object.keys(p.env || {}).forEach(function (k) { env[k] = val(p.env[k]); });
    return { set: c, env: env, why: why };
  }
