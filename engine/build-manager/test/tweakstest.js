/* Tweaks › Build (tweaks-pro.js) and Tweaks › llama.cpp (tweaks-llama.js) in Chat's real page: the build configuration and
   what it refuses, the cmake arguments it gives, the build script's steps, the measured S26 preset filled from the one SoC
   file (hardware/cpu-clusters), and the port Tweaks edits.   node engine/build-manager/test/tweakstest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
const a = K.app("chat");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")"));
const b = J("TweaksPro.cfg()");
ok(b && b.repo && b.targets && b.targets.length, "a build configuration with a repository and programs", JSON.stringify(b).slice(0, 160));
ok(J("TweaksPro.problems(TweaksPro.cfg())").length === 0, "the default configuration has no problems", J("TweaksPro.problems(TweaksPro.cfg())").join(" / "));
const bad = (patch) => J("TweaksPro.problems(Object.assign(TweaksPro.cfg(), " + JSON.stringify(patch) + "))");
ok(bad({ repo: "http://x.example/llama.cpp" }).some((p) => /https git/.test(p)), "a non-https repository is refused");
ok(bad({ ref: "main; rm -rf ~" }).some((p) => /branch, tag or commit/.test(p)), "a ref with shell characters is refused");
ok(bad({ cflags: "-O3 $(curl x)" }).some((p) => /Extra flags/.test(p)), "flags with shell characters are refused");
ok(bad({ tsan: true, asan: true }).some((p) => /sanitizers/.test(p)) && bad({ targets: [] }).some((p) => /at least one program/.test(p)), "impossible combinations are named");
const args = J("TweaksPro.cmakeArgs(Object.assign(TweaksPro.cfg(), { vulkan: false, opencl: false }))");
ok(args[0].indexOf("-G ") === 0 && args.includes("-DLLAMA_BUILD_EXAMPLES=OFF") && !args.some((x) => /VULKAN_VALIDATE|OPENCL_EMBED/.test(x)), "cmake arguments: the generator first, examples off, no Vulkan or OpenCL extras when those are off", args.join(" "));
const sc = a.run("TweaksPro.script(TweaksPro.cfg(), TweaksPro.cmakeArgs(TweaksPro.cfg()), {})");
ok(typeof sc === "string" && /STEP/.test(sc) && /\.meridian\/bin/.test(sc), "the build script echoes each STEP and lands in ~/.meridian/bin");
/* the S26 preset comes from the one SoC file */
const s26 = J("TweaksPro.builtin.find(function (p) { return p.soc === 'exynos2600'; }) || null");
const soc = J("SOC_PRESETS.list.find(function (x) { return x.id === 'exynos2600'; }) || null");
ok(s26 && soc && s26.name === soc.preset.name && s26.builtin === true, "Tweaks' measured S26 preset is the SoC file's (no second copy)", s26 && s26.name);
ok(s26 && s26.run.fa === "off" && s26.run.ctk === "f16" && soc.fa[0] === "off" && soc.ctk[0] === "f16", "it starts with flash attention off and the K cache at f16, as measured", s26 && JSON.stringify(s26.run));
/* the port Tweaks edits: the one picked if it is a port, else the one worked in */
a.run("X.llamaPort = 0;");
ok(J("MeridianLlama.port()") === J("workPort()"), "nothing picked: Tweaks edits the port the owner works in");

const envScript = a.run("TweaksPro.envScript(Object.assign(TweaksPro.cfg(), { driver: 'system', env: { GGML_VK_PREFER_HOST_MEMORY: '1' } }))");
ok(/^set -e\n/.test(envScript) && /mv -f \$HOME\/\.meridian\/env.new/.test(envScript) && /\} \|\| true$/.test(envScript), "runtime environment writes fail closed while optional vulkaninfo diagnostics cannot turn a successful write into failure");
const radvEnv = a.run("TweaksPro.envScript(Object.assign(TweaksPro.cfg(), { driver: 'radv', env: {} }))");
ok(/if \[ -n "\$Z" \].*then/.test(radvEnv) && /if \[ -s \$R\/vulkan\.radeon\.so \]/.test(radvEnv), "an existing RADV driver remains active when no newer archive is downloaded");
ok(J("TweaksPro.envApplied({ ok: true, out: 'DRIVER system\\nexit 0' })") === true, "an ended Termux job is accepted only with shell exit 0");
ok(J("TweaksPro.envApplied({ ok: true, out: 'NODRIVER radv\\nexit 0' })") === false && J("TweaksPro.envApplied({ ok: true, out: 'exit 3' })") === false && J("TweaksPro.envApplied({ ok: false, out: '' })") === false, "missing driver, nonzero exit and lost job all remain unapplied");
const llamaUi = fs.readFileSync(path.join(__dirname, "..", "web", "tweaks-llama.js"), "utf8");
ok(/T\.envApplied && T\.envApplied\(r\)/.test(llamaUi) && /b\.envDirty = !ok/.test(llamaUi), "the llama Tweaks auto-apply keeps dirty state when Termux fails");
const proUi = fs.readFileSync(path.join(__dirname, "..", "web", "tweaks-pro.js"), "utf8");
ok(/var out = String\(r && r\.out \|\| ""\)\.trim\(\), applied = envApplied\(r\)/.test(proUi) && /b\.envDirty = !applied/.test(proUi), "the Build Manager apply button reports the real Termux result");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
