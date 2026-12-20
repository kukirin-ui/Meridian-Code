/* Search by meaning keeps the newest 64 answers, and none outlives what they were ranked against: a new pack, index
   model, embedding model, vector size or card count, or the service going away, drops them (ported from
   engineering/core-audit-completion).   node tools/check/test_stations.js engine/search-index */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require("fs"), vm = require("vm"), assert = require("assert");
let stored = null, calls = 0, generation = 1, healthOffline = false;
const health = {
  ready: true, index: true, embedding: true, dim: 1024, count: 3553,
  pack: "pack-v1", model: "index-model-v1.gguf", embedding_model: "embed-model-v1.gguf"
};
const win = {
  localStorage: { getItem: () => stored, setItem: (k, v) => { stored = v; } },
  fetch: async (url, opts) => {
    if (url.endsWith("/health")) return healthOffline ? { ok: false, json: async () => ({}) } : { ok: true, json: async () => Object.assign({}, health) };
    assert.strictEqual(url, "http://127.0.0.1:8086/search");
    calls++;
    const body = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ results: [{ id: "generation-" + generation, kind: body.kind || "all" }] }) };
  },
  setInterval: () => 1,
  addEventListener: () => {},
  MeridianClock: { every: () => ({ stop() {} }), roster: () => [] },
  MeridianBus: { model: job => job === "search" ? 8086 : 0 }
};
vm.runInNewContext(__K.page + "\n" + fs.readFileSync(__K.web("embedding-search.js"), "utf8"), {
  window: win, MeridianBus: win.MeridianBus, Promise, Error, Object, String, JSON, Map
});
const E = win.MeridianEmbeddingSearch;

(async function () {
  assert(E.enabled(), "default enabled");
  assert.strictEqual(win.MeridianPage.need("search.embedding"), E, "engine exposes the typed page capability");
  await E.refresh();
  assert(E.state().ready, "health marks the index ready");

  let data = await E.search("why does adb fail", { kind: "skill" });
  assert.strictEqual(data[0].id, "generation-1");
  await E.search("why does adb fail", { kind: "skill" });
  assert.strictEqual(calls, 1, "same query and kind are cached");
  await E.search("why does adb fail", { kind: "fix" });
  assert.strictEqual(calls, 2, "different card kinds have separate cache entries");

  /* A rebuilt pack must never reuse results ranked against the previous pack. */
  health.pack = "pack-v2"; generation++;
  await E.refresh();
  data = await E.search("why does adb fail", { kind: "skill" });
  assert.strictEqual(data[0].id, "generation-2");
  assert.strictEqual(calls, 3, "pack change invalidates cached results");

  /* The index model and serving embedding model are independent parts of the cache identity. */
  health.model = "index-model-v2.gguf"; generation++;
  await E.refresh();
  data = await E.search("why does adb fail", { kind: "skill" });
  assert.strictEqual(data[0].id, "generation-3");
  assert.strictEqual(calls, 4, "index model change invalidates cached results");

  health.embedding_model = "embed-model-v2.gguf"; generation++;
  await E.refresh();
  data = await E.search("why does adb fail", { kind: "skill" });
  assert.strictEqual(data[0].id, "generation-4");
  assert.strictEqual(calls, 5, "serving embedding model change invalidates cached results");

  health.dim = 768; generation++;
  await E.refresh();
  data = await E.search("why does adb fail", { kind: "skill" });
  assert.strictEqual(data[0].id, "generation-5");
  assert.strictEqual(calls, 6, "vector dimension change invalidates cached results");

  health.count = 3554; generation++;
  await E.refresh();
  data = await E.search("why does adb fail", { kind: "skill" });
  assert.strictEqual(data[0].id, "generation-6");
  assert.strictEqual(calls, 7, "indexed card count change invalidates cached results");

  healthOffline = true;
  await E.refresh();
  assert.strictEqual(E.state().ready, false, "health failure marks semantic search unavailable");
  healthOffline = false;
  await E.refresh();
  data = await E.search("why does adb fail", { kind: "skill" });
  assert.strictEqual(data[0].id, "generation-6");
  assert.strictEqual(calls, 8, "service recovery does not reuse the pre-outage cache");

  E.setEnabled(false);
  assert.deepStrictEqual(Array.from(await E.search("why does adb fail", { kind: "skill" })), [], "disabled semantic search fails closed");
  E.setEnabled(true);
  assert.strictEqual(stored, "1");
  console.log("all embedding-search cache identity checks passed");
})().catch(e => { console.error(e); process.exit(1); });
