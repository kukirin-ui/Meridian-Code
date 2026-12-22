/* engine/port-preset: the preset a port starts from, made from what the page's settings say for it (the model and its
   tune). The flags come from the page's own builders (meshOpts, thinkFlags, meshNgl, loadMode): one start, engine/start-port,
   starts every port from such a preset; nothing else writes a start script. */
(function (W) {
  "use strict";
  var BAD = /['$`;&|<>\\\n\r]/g;   /* what a preset's ARGS never holds (port-preset's check.sh) */
  function presetFor(port, m, tu, role) {
    role = role || "chat"; tu = tu || portTune(meshTuneFor(m), m, port);
    var prof = W.MeridianPorts ? W.MeridianPorts.profile(port) : "gpu", build = prof === "package" ? "package" : prof === "cpu" ? "cpu" : "gpu";
    var ngl = role === "chat" ? meshNgl(m, tu) : (isFinite(tu.ngl) ? tu.ngl : 0);
    var args = [];
    if (role === "chat") {
      args.push("--jinja", thinkFlags(tu)[0], meshOpts(tu, m));
      var moe = !!(m && m.meta && Number(m.meta.experts) > 1), moeAuto = !(tu.adv && tu.adv.moe === "off") && !advOk(tu, "ncmoe");
      args.push("--cache-ram " + (advOk(tu, "cram") ? tu.adv.cram : moe ? "256" : "2048"));
      if (moe && moeAuto && ngl !== 0) args.push("--cpu-moe");
      /* Chats on disk: the server takes a folder for them (tools/server/README.md --slot-save-path); start.sh makes it */
      if (port === MAIN_PORT && slotsOn(tu)) args.push("--slot-save-path " + SLOT_DIR);
    } else {
      args.push("-np 1");
      if (/^\d+$/.test(String(tu.b))) args.push("-b " + tu.b);
      if (/^\d+$/.test(String(tu.ub))) args.push("-ub " + tu.ub);
    }
    var lora = role === "chat" ? meshAdapterSet(m).map(function (a) { return meshPath(a.file); }).filter(function (f) { return /^\/[A-Za-z0-9_.\/+-]+\.gguf$/.test(f); }).join(",") : "";
    var spec = role !== "chat" ? "" : advOk(tu, "spec") ? tu.adv.spec : "auto";
    if (spec === "draft") {   /* a smaller model of the same family writes ahead (docs/speculative.md draft-simple); none on the phone: Auto */
      var dr = draftFor(m, tu);
      if (dr && /^\/[A-Za-z0-9_.\/+-]+\.gguf$/.test(dr.file)) { spec = "off"; args.push("--spec-type draft-simple", "-md " + dr.file, draftFlags(tu), "--spec-draft-n-max " + (advOk(tu, "dmax") ? tu.adv.dmax : "3")); }
      else spec = "auto";
    } else if (role === "chat" && spec !== "off" && spec !== "ngram" && advOk(tu, "dmax")) args.push(ADV_FLAGS.dmax[1](tu.adv.dmax));   /* Words ahead: after start.sh's own 3, so it counts */
    var v = { ROLE: role, PORT: String(port), BUILD: build, MODEL: meshPath(m.file), CTX: String(tu.ctx || 4096), THREADS: String(tu.threads || 4),
      CORES: String(tu.cores || "").replace(/[^0-9,-]/g, ""), NGL: String(ngl), ARGS: args.join(" ").replace(BAD, " ").replace(/\s+/g, " ").trim(),
      WAIT: String(port === MAIN_PORT ? 240 : 180), LORA: lora, SPEC: spec };
    return ["ROLE", "PORT", "BUILD", "MODEL", "CTX", "THREADS", "CORES", "NGL", "ARGS", "WAIT", "LORA", "SPEC"].map(function (k) { return k + "='" + v[k] + "'"; }).join("\n") + "\n";
  }
  W.MeridianPreset = { forModel: presetFor };
})(window);
