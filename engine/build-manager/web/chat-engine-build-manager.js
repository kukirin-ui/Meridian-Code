/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

function xclipse() { return /xclipse/i.test(gpuName()); }
/* 3.0.00: what every llama.cpp program in Termux starts with: your own build when you chose it (Tweaks › Build), the
   Vulkan driver and runtime switches you chose (Tweaks › Drivers: ~/.meridian/vk_icd, ~/.meridian/env), SME2 kernels when
   the model asks (KleidiAI builds), and no filename globbing for the options */
function llamaEnv(tu, port) {   /* port (optional): that port's own pod, Tweaks › Ports (ports-page.js), comes last and wins */
  /* 3.0.32 ~/.meridian/use_build says where the build runs: empty or "all" everywhere, "cpu" or "gpu" only there (the build's
     comparison writes it, tweaks-pro.js compare: on the S26 the owner's build won on the CPU and lost on the GPU) */
  /* a model's own choice wins (tu.bin, set by Auto-tweak's Use this or by hand): "build" or "package" */
  const side = tu && tu.backend === "cpu" ? "cpu" : "gpu";
  const pick = tu && (tu.bin === "build" || tu.bin === "package") ? 'UB=' + (tu.bin === "build" ? "yes" : "no") + '\n'
    : 'UB=""; [ -f $HOME/.meridian/use_build ] && UB=$(cat $HOME/.meridian/use_build) && case "$UB" in ""|all|' + side + ') UB=yes;; *) UB="";; esac\n';
  return 'set -f\n' + pick
    + '[ "$UB" = yes ] && [ -x $HOME/.meridian/bin/llama-server ] && export PATH="$HOME/.meridian/bin:$PATH" LD_LIBRARY_PATH="$HOME/.meridian/bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"\n'
    + '[ -s $HOME/.meridian/vk_icd ] && export VK_ICD_FILENAMES="$(cat $HOME/.meridian/vk_icd)"\n'
    + '[ -f $HOME/.meridian/env ] && . $HOME/.meridian/env\n'
    + smeEnv(tu)
    + (port && window.MeridianPorts ? MeridianPorts.env(port) : '');
}
/* 3.0.00 SME2: llama.cpp reads GGML_KLEIDIAI_SME as a thread cap (unset = auto-detect, 0 = off, N = at most N threads).
   The old switch wrote 1, which held SME2 to one thread: Auto leaves it unset (and drops a stale 1 from Drivers' env). */
function smeMode(v) { v = String(v == null ? "" : v); return v === "off" ? "off" : /^[1-8]$/.test(v) ? v : "auto"; }
function smeEnv(tu) {
  const s = tu ? smeMode(tu.sme) : "auto";
  return s === "off" ? 'export GGML_KLEIDIAI_SME=0\n' : s === "auto" ? '[ "$GGML_KLEIDIAI_SME" = 1 ] && unset GGML_KLEIDIAI_SME\n' : 'export GGML_KLEIDIAI_SME=' + s + '\n';
}
