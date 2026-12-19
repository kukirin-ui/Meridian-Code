const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require('fs'), vm = require('vm'), assert = require('assert');
let stored = null, calls = 0;
const win = {
  localStorage: { getItem: () => stored, setItem: (k,v) => { stored = v; } },
  fetch: async (url, opts) => { calls++; if (url.endsWith('/health')) return { ok:true, json:async()=>({ready:true,index:true,embedding:true,dim:1024,count:3553,pack:'packhash'}) }; assert.strictEqual(url, 'http://127.0.0.1:8086/search'); return { ok:true, json:async()=>({results:[]}) }; },
  addEventListener: () => {},
  setInterval: () => 1,
  MeridianClock: { every: () => ({ stop() {} }), roster: () => [] },
  /* the search port comes from the bus's port table now (8086 in ports.json), not a fixed address */
  MeridianBus: { model: (job) => job === "search" ? 8086 : 0 }
};
/* the library asks kernel/page for the search (search.embedding); nothing is pushed into its global any more (3788d0ff) */
const ctx = { window:win, MeridianBus: win.MeridianBus, Promise, Error, Object, String, JSON };
vm.runInNewContext(__K.page + '\n' + fs.readFileSync(__K.web('embedding-search.js'),'utf8'), ctx);
const handed = () => ctx.MeridianPage.need('search.embedding');
const E = win.MeridianEmbeddingSearch;
assert(E.enabled(), 'default enabled');
E.refresh().then(async st => {
  assert(st.ready && st.index && st.embedding);
  assert.strictEqual(st.count,3553);
  assert.strictEqual(handed(), E, 'the search is handed in through kernel/page');
  assert.strictEqual(E.apply(), true, 'search is on when ready and enabled');
  const data = await handed().search('why does adb fail',{});
  assert.deepStrictEqual(data, []);
  const before = calls;
  E.setEnabled(false); assert.strictEqual(E.apply(), false, 'off turns the search off');
  assert.strictEqual((await handed().search('another question',{})).length, 0, 'off: no results'); assert.strictEqual(calls, before, 'off: no request');
  E.setEnabled(true); assert.strictEqual(E.apply(), true, 'turning it on again brings it back');
  assert.strictEqual(stored,'1');
  assert(calls >= 1);
  console.log('all embedding-search UI runtime checks passed');
}).catch(e=>{ console.error(e); process.exit(1); });
