/* engine/port-preset: the preset a port starts from, made from what the page's settings say for it (the model and its
   tune). The flags come from the page's own builders (meshOpts, thinkFlags, meshNgl, loadMode): one start, engine/start-port,
   starts every port from such a preset; nothing else writes a start script. */
(function (W) {
  "use strict";
  var BAD = /['$`;&|<>\\\n\r]/g;   /* what a preset's ARGS never holds (port-preset's check.sh) */
  /* a mixture of experts: the file says so, and until it was read its name does (a model just put in the list, 30 December: the 35B got every
     layer on the graphics chip because nobody had read its file yet) */
  function mixture(m) {
    if (m && m.meta && m.meta.layers) return Number(m.meta.experts) > 1;
    return /-a\d+(\.\d+)?b\b|gpt-oss|mixtral|[-_.]moe\b/i.test(String((m && (m.file || m.name)) || ""));
  }
  /* larger than the memory a model gets here, and the owner did not choose where it runs */
  function large(m) { return !!m && mixture(m) && Number(m.bytes) > 6e9 && !((m.tune || {}).backend); }
  /* it reads about 25 tokens a second, wherever its owner runs it: what is sent to it is kept short */
  function slow(m) { return !!m && mixture(m) && Number(m.bytes) > 6e9; }
  function presetFor(port, m, tu, role) {
    role = role || "chat"; tu = tu || portTune(meshTuneFor(m), m, port);
    var prof = W.MeridianPorts ? W.MeridianPorts.profile(port) : "gpu", build = prof === "package" ? "package" : prof === "cpu" || prof === "moe" ? prof : "gpu";
    /* a mixture of experts that is larger than the memory a model gets here: read from its file and worked out by the
       processor on the fast cores. The graphics chip only waits for the experts (S26, 28 December, MiniCPM5-15B: 3.4 tokens a
       second with it, 7.9 without, 15.3 with the engine made for it). What the owner set himself (backend) counts first */
    var over = role === "chat" && large(m);
    if (over) tu = Object.assign({}, tu, { backend: "cpu" });
    var ngl = role === "chat" ? meshNgl(m, tu) : (isFinite(tu.ngl) ? tu.ngl : 0);
    var args = [];
    if (role === "chat") {
      args.push("--jinja", thinkFlags(tu)[0], meshOpts(tu, m));
      var moe = mixture(m), moeAuto = !(tu.adv && tu.adv.moe === "off") && !advOk(tu, "ncmoe");
      args.push("--cache-ram " + (advOk(tu, "cram") ? tu.adv.cram : moe ? "256" : "2048"));
      if (moe && moeAuto && ngl !== 0) args.push("--cpu-moe");
      if (over && !advOk(tu, "poll")) args.push("--poll 100");   /* the threads stay awake while an expert is read: they are needed the moment it is there */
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
  W.MeridianPreset = { forModel: presetFor, large: large, mixture: mixture, slow: slow };
})(window);
