const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require('fs'), vm = require('vm'), assert = require('assert');
let stored = null, hooked = null, calls = 0;
const win = {
  localStorage: { getItem: () => stored, setItem: (k,v) => { stored = v; } },
  fetch: async (url, opts) => { calls++; if (url.endsWith('/health')) return { ok:true, json:async()=>({ready:true,index:true,embedding:true,dim:1024,count:3553,pack:'packhash'}) }; assert.strictEqual(url, 'http://127.0.0.1:8086/search'); return { ok:true, json:async()=>({results:[]}) }; },
  addEventListener: () => {},
  setInterval: () => 1,
  MeridianKnowledge: { setRemoteVectorSearch: (fn) => { hooked = fn; } },
  /* the search port comes from the bus's port table now (8086 in ports.json), not a fixed address */
  MeridianBus: { model: (job) => job === "search" ? 8086 : 0 }
};
vm.runInNewContext(__K.page + '\n' + fs.readFileSync(__K.web('embedding-search.js'),'utf8'), { window:win, MeridianBus: win.MeridianBus, Promise, Error, Object, String, JSON });
const E = win.MeridianEmbeddingSearch;
assert(E.enabled(), 'default enabled');
E.refresh().then(async st => {
  assert(st.ready && st.index && st.embedding);
  assert.strictEqual(st.count,3553);
  assert.strictEqual(typeof hooked,'function','remote hook installed when ready and enabled');
  const data = await hooked('why does adb fail',{});
  assert.deepStrictEqual(data, []);
  E.setEnabled(false); assert.strictEqual(hooked,null,'off clears remote hook');
  E.setEnabled(true); assert.strictEqual(typeof hooked,'function','reenabling reinstalls hook');
  assert.strictEqual(stored,'1');
  assert(calls >= 1);
  console.log('all embedding-search UI runtime checks passed');
}).catch(e=>{ console.error(e); process.exit(1); });
