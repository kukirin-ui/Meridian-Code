const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require('fs'), vm = require('vm'), assert = require('assert');
let stored = null, hooked = null, calls = 0, searchCalls = 0;
let pack = "packhash", indexModel = "Qwen3-Embedding-0.6B-Q8_0.gguf", embeddingModel = indexModel, resultId = "fix-v1";
const win = {
  localStorage: { getItem: () => stored, setItem: (k,v) => { stored = v; } },
  fetch: async (url, opts) => {
    calls++;
    if (url.endsWith('/health')) return { ok:true, json:async()=>({ready:true,index:true,embedding:true,dim:1024,count:3553,pack,model:indexModel,embedding_model:embeddingModel}) };
    assert.strictEqual(url, 'http://127.0.0.1:8086/search');
    searchCalls++;
    return { ok:true, json:async()=>({results:[{id:resultId,cosine:0.8}]}) };
  },
  addEventListener: () => {},
  setInterval: () => 1,
  MeridianKnowledge: { setRemoteVectorSearch: (fn) => { hooked = fn; } },
  /* the search port comes from the bus's port table now (8086 in ports.json), not a fixed address */
  MeridianBus: { model: (job) => job === "search" ? 8086 : 0 }
};
vm.runInNewContext(__K.page + '\\n' + fs.readFileSync(__K.web('embedding-search.js'),'utf8'), { window:win, MeridianBus: win.MeridianBus, Promise, Error, Object, String, JSON });
const E = win.MeridianEmbeddingSearch;
assert(E.enabled(), 'default enabled');
E.refresh().then(async st => {
  assert(st.ready && st.index && st.embedding);
  assert.strictEqual(st.count,3553);
  assert.strictEqual(st.model,indexModel);
  assert.strictEqual(typeof hooked,'function','remote hook installed when ready and enabled');

  let data = await hooked('why does adb fail',{});
  assert.strictEqual(data[0].id,'fix-v1');
  data = await hooked('why does adb fail',{});
  assert.strictEqual(data[0].id,'fix-v1');
  assert.strictEqual(searchCalls,1,'same query is served from the cache');

  /* A rebuilt knowledge pack must never reuse results from the previous pack. */
  pack = "packhash-v2"; resultId = "fix-v2";
  st = await E.refresh();
  assert.strictEqual(st.pack,pack);
  data = await hooked('why does adb fail',{});
  assert.strictEqual(data[0].id,'fix-v2');
  assert.strictEqual(searchCalls,2,'pack change invalidates cached results');

  /* A model switch also invalidates the cache, even when pack and dimensions stay the same. */
  embeddingModel = "Qwen3-Embedding-new.gguf"; indexModel = embeddingModel; resultId = "fix-v3";
  st = await E.refresh();
  assert.strictEqual(st.embeddingModel,embeddingModel);
  data = await hooked('why does adb fail',{});
  assert.strictEqual(data[0].id,'fix-v3');
  assert.strictEqual(searchCalls,3,'embedding model change invalidates cached results');

  E.setEnabled(false); assert.strictEqual(hooked,null,'off clears remote hook');
  E.setEnabled(true); assert.strictEqual(typeof hooked,'function','reenabling reinstalls hook');
  assert.strictEqual(stored,'1');
  assert(calls >= 4);
  console.log('all embedding-search UI runtime checks passed');
}).catch(e=>{ console.error(e); process.exit(1); });
