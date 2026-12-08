/* mclock.js 2.5.0: GPU and CPU clocks as measured facts with the file each came from. The one reader for every screen.
   Now = the clock right now; Limit = the current cap (gpu_max_clock, devfreq max_freq, scaling_max_freq);
   Min = the current floor (scaling_min_freq, CPU only); Hardware max = the highest step the hardware lists
   (gpu_freq_table, available_frequencies, cpuinfo_max_freq).
   CPU: one group per kernel policy, exactly as each policy's related_cpus says; never merged, never named by guess. A group is
   "Cluster 0-2"; the kernel's own facts (CPU part from /proc/cpuinfo, cpu_capacity) are shown as they are.
   No reasons are guessed. One copy: kit/hubweb/mclock.js, copied to hub/ and inlined verbatim in Chat, Gaming, Parallel.
   MClock.SH  shell lines for Core or root (prints GN|GL|GT|C rows)   MClock.parse(out)  the rows as an object
   MClock.fromRead(read)  the same through MeridianPhone.sysRead (no Core)   MClock.text(c) / MClock.src(c)  display */
(function (W) {
  'use strict';
  var SH = [
    'gn=; gl=; gt=',
    'if [ -r /sys/kernel/gpu/gpu_clock ]; then d=/sys/kernel/gpu; gn=$d/gpu_clock; gl=$d/gpu_max_clock; gt=$d/gpu_freq_table; [ -r $gt ] || gt=$d/gpu_available_frequencies',
    'elif [ -r /sys/class/kgsl/kgsl-3d0/gpuclk ]; then d=/sys/class/kgsl/kgsl-3d0; gn=$d/gpuclk; gl=$d/devfreq/max_freq; [ -r $gl ] || gl=$d/max_gpuclk; gt=$d/gpu_available_frequencies; [ -r $gt ] || gt=$d/devfreq/available_frequencies',
    'else d=$(ls -d /sys/class/devfreq/*gpu* /sys/class/devfreq/*mali* /sys/class/devfreq/*g3d* 2>/dev/null | head -n 1)',
    '  if [ -n "$d" ]; then gn=$d/cur_freq; gl=$d/max_freq; gt=$d/available_frequencies',
    '  else for f in /sys/class/misc/mali0/device/clock /sys/devices/platform/gpu/clock; do [ -r $f ] && { gn=$f; break; }; done; fi',
    'fi',
    '[ -n "$gn" ] && echo "GN|$gn|$(head -c 40 $gn 2>/dev/null)"',
    '[ -n "$gl" ] && echo "GL|$gl|$(head -c 40 $gl 2>/dev/null)"',
    '[ -n "$gt" ] && echo "GT|$gt|$(cat $gt 2>/dev/null | tr \'\\n\' \' \' | head -c 600)"',
    'for p in /sys/devices/system/cpu/cpufreq/policy*; do [ -d $p ] || continue; r=$(cat $p/related_cpus 2>/dev/null); f=${r%% *}; echo "C|$p|$r|$(cat $p/scaling_cur_freq 2>/dev/null)|$(cat $p/scaling_max_freq 2>/dev/null)|$(cat $p/cpuinfo_max_freq 2>/dev/null)|$(cat $p/scaling_min_freq 2>/dev/null)|$(cat /sys/devices/system/cpu/cpu$f/cpu_capacity 2>/dev/null)"; done',
    'echo "P|$(grep -E "^(processor|CPU part)" /proc/cpuinfo 2>/dev/null | tr -d " \t" | tr "\n" " ")"'
  ].join('\n');

  /* sysfs reports Hz, kHz or MHz depending on the driver; each value is converted on its own */
  function mhz(raw) { var v = Number(String(raw == null ? '' : raw).trim().split(/\s+/)[0]); if (!isFinite(v) || v <= 0) return 0; return v >= 1e7 ? Math.round(v / 1e6) : v >= 1e4 ? Math.round(v / 1e3) : Math.round(v); }
  function top(raw) { var n = String(raw || '').match(/\d+/g) || [], m = 0; n.forEach(function (x) { var v = mhz(x); if (v > m) m = v; }); return m; }
  function cpus(raw) { var n = (String(raw || '').match(/\d+/g) || []).map(Number); if (!n.length) return ''; return n.length === 1 ? 'cpu' + n[0] : 'cpu' + n[0] + '-' + n[n.length - 1]; }
  function ids(raw) { return (String(raw || '').match(/\d+/g) || []).map(Number); }
  function blank() { return { now: 0, limit: 0, hw: 0, src: { now: '', limit: '', hw: '' } }; }
  /* "processor:0 CPUpart:0xd8b processor:1 …" -> { 0: '0xd8b', … } */
  function parts(raw) { var m = {}, cur = -1; String(raw || '').split(/\s+/).forEach(function (t) { var a = t.split(':'); if (/^processor$/i.test(a[0])) cur = Number(a[1]); else if (/^CPUpart$/i.test(a[0]) && cur >= 0 && a[1]) m[cur] = a[1].toLowerCase(); }); return m; }
  function cpuOf(c, p, raw, cur, lim, hw, min, cap) {
    c.name = cpus(raw) || String(p).split('/').pop(); c.ids = ids(raw);
    c.now = mhz(Number(cur) * 1000); c.limit = mhz(Number(lim) * 1000); c.hw = mhz(Number(hw) * 1000); c.min = mhz(Number(min) * 1000);
    c.cap = Number(String(cap || '').trim()) || 0; c.part = '';
    c.src = { now: p + '/scaling_cur_freq', limit: p + '/scaling_max_freq', min: p + '/scaling_min_freq', hw: p + '/cpuinfo_max_freq', cpu: true };
    return c;
  }
  function setParts(r, m) { r.cpu.forEach(function (c) { var s = c.ids.map(function (i) { return m[i]; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }); c.part = s.join(', '); }); }

  function parse(out) {
    var r = { gpu: null, cpu: [] }, pm = {};
    String(out || '').split('\n').forEach(function (l) {
      var p = l.trim().split('|');
      if (p[0] === 'GN' || p[0] === 'GL' || p[0] === 'GT') {
        var g = r.gpu || (r.gpu = blank()), k = p[0] === 'GN' ? 'now' : p[0] === 'GL' ? 'limit' : 'hw';
        g.src[k] = p[1] || ''; g[k] = k === 'hw' ? top(p[2]) : mhz(p[2]);
      } else if (p[0] === 'C' && p.length >= 6) {
        var c = cpuOf(blank(), p[1], p[2], p[3], p[4], p[5], p[6], p[7]);
        if (c.now || c.limit || c.hw) r.cpu.push(c);
      } else if (p[0] === 'P') pm = parts(p.slice(1).join('|'));
    });
    r.cpu.sort(function (a, b) { return (a.ids[0] || 0) - (b.ids[0] || 0); });
    setParts(r, pm);
    if (r.gpu && !r.gpu.now && !r.gpu.limit && !r.gpu.hw) r.gpu = null;
    return r;
  }

  /* without Core: what the app may read itself (fixed paths only, no directory listing) */
  var GPU_SETS = [
    ['/sys/kernel/gpu/gpu_clock', ['/sys/kernel/gpu/gpu_max_clock'], ['/sys/kernel/gpu/gpu_freq_table', '/sys/kernel/gpu/gpu_available_frequencies']],
    ['/sys/class/kgsl/kgsl-3d0/gpuclk', ['/sys/class/kgsl/kgsl-3d0/devfreq/max_freq', '/sys/class/kgsl/kgsl-3d0/max_gpuclk'], ['/sys/class/kgsl/kgsl-3d0/gpu_available_frequencies', '/sys/class/kgsl/kgsl-3d0/devfreq/available_frequencies']],
    ['/sys/class/misc/mali0/device/clock', [], []],
    ['/sys/devices/platform/gpu/clock', [], []]
  ];
  function fromRead(read) {
    var rd = function (p) { try { return String(read(p) || '').trim(); } catch (e) { return ''; } };
    var r = { gpu: null, cpu: [] };
    for (var i = 0; i < GPU_SETS.length && !r.gpu; i++) {
      var s = GPU_SETS[i], v = mhz(rd(s[0])); if (v < 50) continue;
      var g = blank(); g.now = v; g.src.now = s[0];
      s[1].some(function (p) { var x = mhz(rd(p)); if (x) { g.limit = x; g.src.limit = p; } return !!x; });
      s[2].some(function (p) { var x = top(rd(p)); if (x) { g.hw = x; g.src.hw = p; } return !!x; });
      r.gpu = g;
    }
    for (var n = 0; n < 16; n++) {
      var d = '/sys/devices/system/cpu/cpufreq/policy' + n, hw = rd(d + '/cpuinfo_max_freq'); if (!hw) continue;
      var rel = rd(d + '/related_cpus'), f = ids(rel)[0];
      r.cpu.push(cpuOf(blank(), d, rel || String(n), rd(d + '/scaling_cur_freq'), rd(d + '/scaling_max_freq'), hw, rd(d + '/scaling_min_freq'), f == null ? '' : rd('/sys/devices/system/cpu/cpu' + f + '/cpu_capacity')));
    }
    setParts(r, parts(rd('/proc/cpuinfo').split('\n').filter(function (l) { return /^(processor|CPU part)/.test(l); }).join(' ').replace(/[ \t]*:[ \t]*/g, ':').replace(/CPU part/g, 'CPUpart')));
    return r;
  }

  /* "Now 461 · Limit 461 of 980 MHz": facts only, no reason is given for a limit below the hardware max.
     A CPU policy: "Now 2208 · Limit 2304 · Min 400 · Hardware max 2764 MHz" */
  function text(c, hwNote) {
    if (!c) return '';
    if (c.src && c.src.cpu && c.min) return (c.now ? 'Now ' + c.now : 'Now: not readable') + ' · Limit ' + (c.limit || 'not readable') + ' · Min ' + c.min + ' · Hardware max ' + (c.hw ? c.hw + ' MHz' : hwNote || 'not readable');
    var now = c.now ? 'Now ' + c.now : 'Now: not readable', hwTxt = hwNote || 'not readable';
    if (c.limit && c.hw) return now + ' · Limit ' + c.limit + ' of ' + c.hw + ' MHz';
    if (c.limit) return now + ' · Limit ' + c.limit + ' MHz · Hardware max: ' + hwTxt;
    if (c.hw) return now + ' of ' + c.hw + ' MHz · Limit: not readable';
    return now + (c.now ? ' MHz' : '') + ' · Limit: not readable · Hardware max: ' + hwTxt;
  }
  /* the file behind each number; one folder is written once. Never shown on a screen (only the numbers are); the tests use it to
     prove each number was read from the right file on Samsung, Adreno and devfreq GPUs */
  function src(c) {
    if (!c || !c.src) return '';
    var s = c.src, parts = [['now', s.now], ['limit', s.limit], ['min', c.min ? s.min : ''], ['hardware max', s.hw]].filter(function (x) { return x[1]; });
    if (!parts.length) return '';
    var dir = function (p) { return p.slice(0, p.lastIndexOf('/') + 1); }, d0 = dir(parts[0][1]);
    var same = parts.every(function (x) { return dir(x[1]) === d0; }) && parts.length > 1;
    return 'source: ' + (same ? d0 + ' ' : '') + parts.map(function (x) {
      var f = same ? x[1].slice(d0.length) : x[1];
      return x[0] + ' ' + (x[0] === 'hardware max' && !s.cpu ? 'highest in ' : '') + f;
    }).join(' · ');
  }
  /* share of the hardware maximum (0 when it is not known; the limit is never used as the maximum) */
  function pct(c) { return c && c.now && c.hw ? Math.min(100, 100 * c.now / c.hw) : 0; }

  /* a policy's title: "Cluster 0-2" (CPUs from related_cpus), and the kernel's own facts about it, if it gives any */
  function label(c) { var n = c && c.ids && c.ids.length ? c.ids : []; return 'Cluster ' + (n.length ? (n.length === 1 ? n[0] : n[0] + '-' + n[n.length - 1]) : String(c && c.name || '').replace(/^cpu/, '')); }
  function facts(c) { var f = []; if (c && c.part) f.push('CPU part ' + c.part); if (c && c.cap) f.push('capacity ' + c.cap); return f.join(' · '); }

  W.MClock = { SH: SH, parse: parse, fromRead: fromRead, text: text, src: src, pct: pct, mhz: mhz, label: label, facts: facts };
})(window);
