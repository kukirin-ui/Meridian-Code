/* Training traces (meridian-trace.js): off by default and silent, on records prompt + reply + Sandbox verdict, masks
   secrets, writes JSONL to Termux in base64 pieces, keeps the queue when Termux fails, and diag-fix attaches the trace.
   node tests/tracetest.js */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
let fails = 0;
const ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!c) fails++; };
const store = () => ({ data: {}, getItem(k) { return Object.prototype.hasOwnProperty.call(this.data, k) ? this.data[k] : null; }, setItem(k, v) { this.data[k] = String(v); } });

function world(jobImpl) {
  const files = {}, jobs = [];
  const SB = { job(cmd, ms) { jobs.push(cmd); return jobImpl ? jobImpl(cmd, files) : fake(cmd, files); } };
  const W = { localStorage: store(), MeridianSandbox: SB, Date, Math, Promise, JSON, console, setTimeout, clearTimeout, Buffer, unescape, encodeURIComponent };
  W.window = W; W.globalThis = W;
  vm.runInNewContext(__K.page, W);
  vm.runInNewContext(fs.readFileSync(__K.web("meridian-trace.js"), 'utf8'), W, { filename: 'meridian-trace.js' });
  return { W, T: W.MeridianTrace, files, jobs };
}
function fake(cmd, files) {
  const m = cmd.match(/printf '%s' '([A-Za-z0-9+/=]*)' \| base64 -d (>>?) "([^"]+)"/), j = cmd.match(/-eq (\d+) \] && cat "([^"]+)" >> "([^"]+)"/);
  if (m) files[m[3]] = Buffer.concat([m[2] === '>' ? Buffer.alloc(0) : files[m[3]] || Buffer.alloc(0), Buffer.from(m[1], 'base64')]);
  else if (j) { if ((files[j[2]] || '').length !== Number(j[1])) return Promise.resolve({ out: '', code: 1 }); files[j[3]] = (files[j[3]] || '') + files[j[2]].toString('utf8'); delete files[j[2]]; }
  else return Promise.resolve({ out: 'bad command', code: 1 });
  return Promise.resolve({ out: 'TRACE_OK\n', code: 0 });
}
const P = { system: 'You fix bugs in programs.', user: 'The program fails.\nKEY = "sk-abcdefghijklmnopqrstuv"\npassword=hunter2secret', maxTokens: 512 };
const C = { id: 'gen-py-0001', lang: 'python', family: 'off-by-one' };
const FX = (T, extra) => Object.assign({ changed: true, model: 'fixer:qwen3.5-2b', role: 'fixer', note: 'Edited a.py',
  trace: T.capture(P, '<think>x</think>\nCAUSE: loop runs one past the end\nREGION 1\n```python\nfor i in range(n):\n```', { temperature: 0.2, form: 'region', lang: 'python', cards: [{ id: 'k06' }] }) }, extra || {});

(async () => {
  // 1. Off by default: nothing captured, nothing recorded, nothing written.
  let w = world();
  ok(w.T.on() === false, 'traces are off by default');
  ok(w.T.capture(P, 'x', {}) === null, 'capture returns nothing while off');
  ok(w.T.record(C, { changed: true, trace: { system: 'a' } }, { pass: true }, 'fixer') === false, 'record does nothing while off');
  ok(w.jobs.length === 0 && w.T.stats().recorded === 0, 'no Termux job while off');

  // 2. On: a pass and a failure are recorded with the Sandbox's verdict; secrets are masked.
  w.T.set(true);
  ok(w.T.record(C, FX(w.T), { pass: true, exit: 0, ms: 120 }, 'fixer', ''), 'a pass is recorded');
  ok(w.T.record(C, FX(w.T), { pass: false, exit: 1, err: 'IndexError: list index out of range' }, 'fixer', ' (crashes: IndexError)'), 'a crash is recorded');
  ok(w.T.record(C, FX(w.T, { changed: false, note: 'Model returned only thinking, no code.' }), { pass: false, skipped: true }, 'helper', ''), 'a reply with no candidate is recorded');
  let s = w.T.stats();
  ok(s.recorded === 3 && s.queued === 3, 'three records queued', JSON.stringify(s));
  ok(s.byOutcome.pass === 1 && s.byOutcome.crash === 1 && s.byOutcome['no-candidate'] === 1, 'outcomes come from the verdict', JSON.stringify(s.byOutcome));
  let r = await w.T.flush();
  ok(r.ok && r.written === 3, 'flush writes the queue to Termux', JSON.stringify(r));
  const name = Object.keys(w.files)[0] || '';
  ok(/\$HOME\/meridian-train\/traces-\d{8}\.jsonl$/.test(name), 'one file per day in ~/meridian-train', name);
  const lines = (w.files[name] || '').trim().split('\n').map(l => JSON.parse(l));
  ok(lines.length === 3, 'three JSON lines in the file');
  const all = JSON.stringify(lines);
  ok(!/sk-abcdefghijklmnopqrstuv/.test(all) && !/hunter2secret/.test(all), 'secrets are masked', all.slice(0, 0));
  ok(lines[0].masked >= 2 && /<SECRET>/.test(lines[0].user), 'masked count and marker are kept');
  ok(lines[0].verdict.outcome === 'pass' && lines[0].verdict.pass === true && lines[0].line === 1, 'pass record: outcome, line 1');
  ok(lines[1].verdict.outcome === 'crash' && lines[1].verdict.why === 'crashes: IndexError', 'crash record keeps the reason', JSON.stringify(lines[1].verdict));
  ok(lines[2].verdict.outcome === 'no-candidate' && lines[2].line === 2, 'no-candidate record from line 2');
  ok(lines[0].reply.indexOf('<think>') === 0 && lines[0].cards[0] === 'k06' && lines[0].form === 'region', 'raw reply, cards and form are kept');
  ok(w.T.stats().queued === 0 && w.T.stats().written === 3, 'queue is empty after a good write');

  // 3. A big record is split into several Termux jobs and still decodes whole.
  w.jobs.length = 0;
  const big = FX(w.T); big.trace.reply = 'y'.repeat(50000) + 'č';
  w.T.record(C, big, { pass: false, exit: 0, diff: 'wrong' }, 'judge', '');
  r = await w.T.flush();
  ok(r.ok && w.jobs.length >= 2, 'a long record goes in more than one job', 'jobs ' + w.jobs.length);
  const last = (w.files[name] || '').trim().split('\n').pop();
  let bigRec = null; try { bigRec = JSON.parse(last); } catch (e) { }
  ok(bigRec && bigRec.reply.length === 50001 && bigRec.reply.endsWith('č') && bigRec.verdict.outcome === 'wrong-output' && bigRec.line === 3, 'the long record decodes whole (UTF-8 kept)');

  // 4. Termux fails: nothing is lost, the queue stays and the problem is shown.
  w = world(() => Promise.resolve({ out: 'Permission denied', code: 1 }));
  w.T.set(true);
  w.T.record(C, FX(w.T), { pass: true }, 'fixer', '');
  r = await w.T.flush();
  ok(!r.ok && w.T.stats().queued === 1 && w.T.stats().lost === 0 && /Termux did not write/.test(w.T.stats().lastError), 'a failed write keeps the queue and says why');
  ok(/Last problem/.test(w.T.html()) && /Write now/.test(w.T.html()), 'the panel shows the problem and a Write now button');

  // 4b. The audit of 24.12.: a half written piece, a record that comes while the queue is on its way, a secret on a cut, no filter.
  let n = 0; w = world((cmd, files) => (++n === 2 ? Promise.resolve({ out: '', code: 1 }) : fake(cmd, files)));
  w.T.set(true); const two = FX(w.T); two.trace.reply = 'z'.repeat(50000); w.T.record(C, two, { pass: true }, 'fixer', '');
  r = await w.T.flush(); ok(!r.ok && !Object.keys(w.files).some(f => /\/traces-/.test(f)), 'a piece that fails leaves nothing in the day\'s file', Object.keys(w.files).join(' '));
  r = await w.T.flush();
  const whole = Object.keys(w.files).filter(f => /\/traces-/.test(f)).map(f => w.files[f]).join('').trim().split('\n');
  ok(r.ok && whole.length === 1 && JSON.parse(whole[0]).reply.length === 50000, 'and the next try writes it once, whole', String(whole.length));
  let let_go = null; w = world((cmd, files) => new Promise(res => { let_go = () => res(fake(cmd, files)); if (let_go.now) let_go(); }));
  w.T.set(true); w.T.record(Object.assign({}, C, { id: 'first' }), FX(w.T), { pass: true }, 'fixer', '');
  const writing = w.T.flush();
  for (let i = 0; i < 14; i++) { const x = FX(w.T); x.trace.reply = 'q'.repeat(60000); x.trace.user = 'r'.repeat(60000); w.T.record(Object.assign({}, C, { id: 'later-' + i }), x, { pass: true }, 'fixer', ''); }
  for (let i = 0; i < 40; i++) { if (let_go) let_go(); await new Promise(res => setTimeout(res, 2)); }
  r = await writing;
  const left = JSON.parse(w.W.localStorage.data['md-trace-queue']).map(l => JSON.parse(l).case);
  ok(r.ok && w.T.stats().lost > 0 && left[left.length - 1] === 'later-13' && left.length + w.T.stats().lost + r.written === 15, 'what came while the queue was being written is not cut off by mistake', JSON.stringify({ left, lost: w.T.stats().lost, written: r.written }));
  w = world(); w.T.set(true);
  const key = 'sk-' + 'abcdefghij'.repeat(4), at = 'x'.repeat(590) + ' ' + key;
  w.T.record({ id: 'token=supersecret77', family: 'password=supersecret88' }, FX(w.T, { note: at, model: key }), { pass: false, diff: 'x'.repeat(1990) + ' ' + key }, 'fixer', at.slice(400));
  ok(!/sk-abc|supersecret/.test(w.W.localStorage.data['md-trace-queue']), 'a secret on a cut, in a name or in the reason is masked too', w.W.localStorage.data['md-trace-queue'].slice(-700));
  vm.runInContext('MeridianPage = { need() { return null; }, provide() { } }', w.W);
  ok(w.T.record(C, FX(w.T), { pass: true }, 'fixer', '') === false && /secret filter/.test(w.T.stats().lastError), 'without the secret filter nothing is kept, and that is said');

  // 5. diag-fix attaches the trace to each attempt only while traces are on.
  const D = {}, W2 = { MeridianDiag: D, MeridianBus: { read: () => null }, MeridianWork: { available: () => '' }, MeridianData: {},
    localStorage: store(), setTimeout, clearTimeout, Date, Math, Promise, console, Buffer, unescape, encodeURIComponent };
  W2.window = W2; W2.globalThis = W2;
  vm.runInNewContext(fs.readFileSync(__K.web("meridian-trace.js"), 'utf8'), W2, { filename: 'meridian-trace.js' });
  vm.runInNewContext(fs.readFileSync(__K.web("meridian-diag-fix.js"), 'utf8'), W2, { filename: 'meridian-diag-fix.js' });
  const src = fs.readFileSync(__K.web("meridian-diag-fix.js"), 'utf8');
  ok(/rawText = r && typeof r\.text === "string"/.test(src) && /MeridianTrace\.capture\(ctx\.p, rawText/.test(src), 'diag-fix keeps the raw reply for the trace');
  const af = fs.readFileSync(__K.web("meridian-autofeed.js"), 'utf8');
  ok(/prove\(c, fx\.files\)\.then\(function \(v\) \{\s*word\(v\); trace\(fx, v, by\);/.test(af), 'AutoFeed records the verdict right after the Sandbox');
  const page = fs.readFileSync(path.join(__K.root, "front/parallel/web/index.html"), 'utf8');
  ok(page.indexOf('<script src="meridian-trace.js"></script>') > 0 && page.indexOf('meridian-trace.js') < page.indexOf('meridian-autofeed.js"'), 'Parallel loads meridian-trace.js before AutoFeed');

  console.log(fails ? fails + ' FAILED' : 'all ok');
  process.exit(fails ? 1 : 0);
})();
