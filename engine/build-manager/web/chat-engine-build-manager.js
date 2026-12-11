/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* the port parcel the owner works in, in the top bar's corner: a marker the owner switches by hand (Seat 1, Seat 2,
   the CPU build, the embedding model). Nothing changes it by itself; a backup answer does not. Tweaks › Ports
   marks that port. */
function workPort() {
  const P = (window.MeridianPorts && MeridianPorts.syncExtra && MeridianPorts.syncExtra()) || (window.MeridianPorts && MeridianPorts.PORTS) || [];
  if (P.some(function (x) { return x.port === Number(X.workPort); })) return Number(X.workPort);
  const main = window.MeridianBus && MeridianBus.named ? MeridianBus.named("main") : 0;
  return main || (P[0] && P[0].port) || 0;
}
/* each entry: English and Croatian [title, text]; cores: add this phone's core layout; layers: add the model's layer count */
const HELP = {
  backend: { en: ["Backend", '<p><b>GPU</b>: all layers on the GPU (Vulkan). Usually fastest for small models.</p><p><b>CPU only</b>: no GPU (-ngl 0). Safe when Vulkan crashes.</p><p><b>CPU + GPU</b>: whole layers split. The last N layers (your <b>GPU layers</b>) run on the GPU, the first ones on the CPU. The card says how many of the model&#39;s layers go where.</p><p><b>GPU + CPU (feed-forward on CPU)</b>: every layer runs on the GPU, but each layer&#39;s feed-forward weights (most of the file) stay on the CPU (<code>-ot ffn_=CPU</code>). The GPU does attention, the part that grows with a long chat.</p><p><b>GPU + CPU (attention on CPU)</b>: the reverse (<code>-ot attn_=CPU</code>): feed-forward on the GPU, attention on the CPU. Try both with Speed test: which wins depends on the model and the phone.</p><p><b>Auto</b>: tries GPU, falls back to CPU if it fails. For beginners.</p>'] },
  threads: { cores: true, en: ["Threads (-t)", '<p>How many CPU threads llama uses. Type one number, e.g. <code>3</code>.</p><p>Rule: use the same number as the cores you pin in <b>CPU cores</b> (6-8 is 3 cores → <code>3</code>). More threads than cores is slower.</p>'] },
  cores: { cores: true, en: ["CPU cores (taskset -c)", '<p>Which cores llama may run on. Empty = all cores.</p><p>Write a range or a list: <code>6-8</code>, <code>4-7</code>, <code>2,3,6</code>. Core numbers start at 0.</p><p>Pin to the fast cores and set <b>Threads</b> to how many you picked. Slow (efficiency) cores pull the speed down.</p><p class="x-muted">Uses <code>taskset</code> (pkg install util-linux). Not every phone is the same: the list below is read from this phone.</p>'] },
  ngl: { layers: true, en: ["GPU layers (-ngl)", '<p>How many model layers go to the GPU.</p><p><b>GPU</b>: leave 99 (all). <b>CPU only</b>: ignored (0). <b>CPU + GPU</b>: type a part, e.g. <code>14</code> of 28. Empty or 99 there = half.</p><p>More layers on the GPU = less CPU work but more GPU memory. If loading fails, lower it.</p>'] },
  ctx: { en: ["Context (-c)", '<p>How many tokens the model keeps in mind (your messages + its answers). E.g. <code>4096</code>, <code>8192</code>.</p><p>Bigger needs more RAM. The Memory check page shows what fits.</p>'] },
  b: { en: ["Batch (-b)", '<p>Tokens read per step when the prompt is processed. Empty = llama default (2048). Smaller, e.g. <code>512</code>, saves RAM.</p>'] },
  ub: { en: ["Micro batch (-ub)", '<p>Physical batch size, must be ≤ Batch. Empty = default (512). Try <code>256</code> or <code>128</code> if the GPU runs out of memory.</p>'] },
  n: { en: ["Max reply (-n)", '<p>Longest answer in tokens. Empty = no limit. E.g. <code>512</code> keeps replies short.</p>'] },
  fa: { en: ["Flash attention (-fa)", '<p>Faster attention, less memory. <b>Auto</b> lets llama decide. Needed for q8_0/q4_0 KV cache. Turn <b>Off</b> if the model fails to load on the GPU.</p><p>On an Xclipse GPU (Galaxy S26 and its family) it starts <b>Off</b> unless you choose: measured on the S26, with 4K tokens in the chat it read the prompt about ten times slower with it on, for about a quarter more generation speed.</p>'] },
  ctk: { en: ["KV cache (-ctk/-ctv)", '<p>How the context memory is stored. <b>f16</b> is default. <b>q8_0</b> halves it, <b>q4_0</b> quarters it, with a small quality loss. Q8/Q4 usually need flash attention on.</p>'] },
  extra: { en: ["Extra flags", '<p>Any other llama-server flags, typed as in Termux, e.g. <code>--temp 0.6 --top-k 20</code>.</p><p>For core pinning use the <b>CPU cores</b> field, not here.</p>'] }
};

