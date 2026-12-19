/* Model Intelligence contract: no model is required, three seats stay distinct, calibration uses Sandbox outcomes,
   identity matches the configured model names, and context guards never silently drop code/ICM data.
   node tests/modelintelligencetest.js */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const store = { data: {}, getItem(k) { return Object.prototype.hasOwnProperty.call(this.data, k) ? this.data[k] : null; },
  setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } };
const bus = { read(k) { return k === 'prm.engine' ? { data: {
  name: 'llama-coder-3b', url: 'http://127.0.0.1:8080', ctx: 8192,
  helper: { name: 'deepseek-r1-1.5b', url: 'http://127.0.0.1:8081', ctx: 1024 },
  judge: { name: 'qwen-coder-7b', url: 'http://127.0.0.1:8082', ctx: 16384 }
} } : null; } };
const D = {};
const W = { MeridianDiag: D, MeridianBus: bus, MeridianWork: { available: () => '1' }, MeridianData: {},
  localStorage: store, setTimeout, clearTimeout, Date, Math, Promise, console };
W.window = W;
vm.runInNewContext(fs.readFileSync(__K.web("meridian-diag-fix.js"), 'utf8'), W, { filename: 'meridian-diag-fix.js' });
const MI = D.fix.modelIntelligence; let fails = 0;
const ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!c) fails++; };

// 1. A model-free install remains valid: no model rows are invented by reading the calibration store.
store.data = {};
ok(MI.calibration().length === 0, 'fresh model calibration is empty');
const simple = MI.complexity({ files: [{ broken: 'print(1)' }], error: 'NameError' });
ok(simple.level === 'low' && simple.files === 1, 'simple task is classified as low complexity', JSON.stringify(simple));
const complex = MI.complexity({ files: [{ broken: 'x\n'.repeat(180) }, { broken: 'y\n'.repeat(180) }], error: 'x'.repeat(1300), run: { build: 'make' } });
ok(complex.level === 'high' && complex.files === 2, 'multi-file build task is classified as high complexity', JSON.stringify(complex));

// 2. Each role has independent model calibration; ladder prefixes normalize to the selected model identity.
const a = MI.recordOutcome({ role: 'fixer', model: 'chat:llama-coder-3b', passed: true, changed: true });
MI.recordOutcome({ role: 'helper', model: 'helper:deepseek-r1-1.5b', passed: false, changed: true });
MI.recordOutcome({ role: 'judge', model: 'judge:qwen-coder-7b', passed: true, changed: true });
const rows = MI.calibration();
ok(rows.length === 3 && rows.some(x => x.role === 'fixer' && x.model === 'llama-coder-3b' && x.passed === 1), 'three roles remain separately calibrated');
const plan = MI.recommend({ files: [{ broken: 'x\n'.repeat(400) }, { broken: 'y' }], error: 'bad', run: { build: 'make' } });
ok(plan.models.length === 3 && plan.models.every(x => x.recommended), 'high-complexity tasks recommend all configured seats');
ok(plan.models.find(x => x.role === 'fixer').calibration === 'provisional', 'calibration remains provisional below five Sandbox outcomes');
for (let i = 0; i < 4; i++) MI.recordOutcome({ role: 'fixer', model: 'chat:llama-coder-3b', passed: true, changed: true });
const measured = MI.recommend({ files: [{ broken: 'x' }] }).models.find(x => x.role === 'fixer');
ok(measured.calibration === 'measured' && measured.measuredReliability > 0.7, 'five real outcomes enable measured reliability for the configured model');
for (let i = 0; i < 70; i++) MI.recordOutcome({ role: 'fixer', model: 'model-' + i, passed: i % 2 === 0, changed: true });
ok(MI.calibration().length <= 64, 'calibration storage is bounded to 64 role/model rows');

// 3. Context guard respects the declared context, preserves core/code, compacts only optional debugger detail, then fails closed.
const p = { system: 'system', user: 'ICM CARD\nSOURCE CODE\nWhat the debugger saw when it ran the program (real values, not guesses):\n' + 'debug '.repeat(4000), maxTokens: 2048 };
const fit = MI.contextBudget(p, 'fixer');
ok(fit.ok && /ICM CARD/.test(fit.request.user) && /SOURCE CODE/.test(fit.request.user) && /debugger detail compacted/.test(fit.request.user), 'context fit compacts optional debugger detail but preserves ICM and source');
const tiny = MI.contextBudget({ system: 's', user: 'CODE '.repeat(10000) }, 'fixer');
ok(!tiny.ok && /No Core cards or code were silently dropped/.test(tiny.why), 'oversized required context is rejected rather than silently truncated');
const smallCtx = MI.contextBudget({ system: 's', user: 'code' }, 'helper');
ok(smallCtx.ok && smallCtx.context === 1024, 'helper context uses its own declared small context size without inflating it');
const autoFeed = fs.readFileSync(__K.web("meridian-autofeed.js"), 'utf8');
ok(/fx\.changed && fx\.model && !fx\.pattern && v && !v\.error && !v\.skipped/.test(autoFeed), 'calibration excludes skipped, template-only and Sandbox infrastructure outcomes');

// Core keeps the one record for every app: the page's rows go there once, outcomes and calibration then come from Core.
{
  const core = { rows: {}, imports: 0, recorded: 0 };
  W.MeridianData.call = (m, j) => {
    const a = JSON.parse(j);
    if (m === 'fixer.importCalibration') { core.imports++; Object.keys(a.rows).forEach(k => { if (!core.rows[k]) core.rows[k] = a.rows[k]; }); return JSON.stringify({ ok: true, added: Object.keys(a.rows).length }); }
    if (m === 'fixer.recordOutcome') { core.recorded++; return JSON.stringify({ ok: true, row: { role: a.role, model: 'core-' + a.model, attempts: 1, passed: a.passed ? 1 : 0, failed: a.passed ? 0 : 1, changed: 1, reliability: 0.5, evidence: 'provisional', lastAt: 1 } }); }
    if (m === 'fixer.calibration') return JSON.stringify({ ok: true, rows: [{ role: 'fixer', model: 'from-core', attempts: 9, passed: 8, reliability: 0.8, evidence: 'measured' }] });
    return 'null';
  };
  const before = JSON.stringify(store.data['md-model-calibration-v1'] || '');
  const row = MI.recordOutcome({ role: 'fixer', model: 'x', passed: true, changed: true });
  ok(core.imports === 1 && store.data['md-model-calibration-v1-sent'] === '1', 'the page sends its own rows to Core once');
  ok(row.model === 'core-x' && core.recorded === 1, 'an outcome is recorded in Core');
  ok(JSON.stringify(store.data['md-model-calibration-v1'] || '') === before, 'the page record is left as it was (kept for when Core is away)');
  ok(MI.calibration()[0].model === 'from-core' && core.imports === 1, 'calibration comes from Core; nothing is sent twice');
  W.MeridianData.call = () => { throw new Error('Core away'); };
  ok(MI.recordOutcome({ role: 'fixer', model: 'y', passed: false }).model === 'y', 'with Core away the page records on its own');
  delete W.MeridianData.call;
}

console.log(fails ? fails + ' FAILED' : 'all ok');
process.exit(fails ? 1 : 0);
