/* The move of the pages' saved data off file:// (meridian-origin-move.js), run against an in-memory localStorage and
   IndexedDB per origin and a bridge that keeps entries like OriginMove.java: export from the old origin, import into a
   new one, read back, compare. node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const SRC = read("front/shell/web/meridian-origin-move.js");

/* Node 22 structuredClone currently turns a File into a Blob. IndexedDB's structured clone must preserve File metadata. */
function clone(v) {
  if (typeof File !== "undefined" && v instanceof File)
    return new File([v], v.name, { type: v.type, lastModified: v.lastModified });
  if (typeof Blob !== "undefined" && v instanceof Blob) return new Blob([v], { type: v.type });
  return structuredClone(v);
}

function storage() {
  const m = new Map();
  return { get length() { return m.size; }, key(i) { return [...m.keys()][i] ?? null; }, getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(String(k), String(v)); }, removeItem(k) { m.delete(k); }, clear() { m.clear(); }, _m: m };
}
/* enough of IndexedDB for the move: databases(), open with versions and upgrades, stores with keyPath and indexes,
   getAll/getAllKeys/put in transactions that complete after their requests */
function idb() {
  const dbs = new Map(), later = (f) => setTimeout(f, 0);
  const list = (m) => { const a = [...m.keys()].sort(); a.contains = (n) => a.includes(n); return a; };
  const cmp = (a, b) => (typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a === "number" ? -1 : 1);
  function store(st, tx) {
    return {
      get keyPath() { return st.keyPath; }, get autoIncrement() { return st.autoIncrement; }, get indexNames() { return list(st.indexes); },
      index(n) { return Object.assign({}, st.indexes.get(n)); },
      createIndex(n, kp, o) { st.indexes.set(n, { keyPath: kp, unique: !!(o && o.unique), multiEntry: !!(o && o.multiEntry) }); },
      getAllKeys() { return tx.req(() => [...st.data.values()].sort((a, b) => cmp(a[0], b[0])).map((e) => e[0])); },
      getAll() { return tx.req(() => [...st.data.values()].sort((a, b) => cmp(a[0], b[0])).map((e) => clone(e[1]))); },
      put(v, k) {
        if (tx.mode !== "readwrite") throw new Error("ReadOnlyError");
        const key = st.keyPath == null ? k : v[st.keyPath];
        return tx.req(() => { st.data.set(JSON.stringify(key), [key, clone(v)]); return key; });
      }
    };
  }
  function txn(d, mode) {
    const t = { mode, pending: 0, done: false, oncomplete: null, onerror: null, onabort: null,
      req(fn) {
        const r = { result: undefined, onsuccess: null, onerror: null }; t.pending++;
        later(() => { try { r.result = fn(); if (r.onsuccess) r.onsuccess(); } catch (e) { r.error = e; if (r.onerror) r.onerror(); } t.pending--; t.check(); });
        return r;
      },
      check() { if (!t.pending && !t.done) { t.done = true; later(() => t.oncomplete && t.oncomplete()); } },
      objectStore(n) { const st = d.stores.get(n); if (!st) throw new Error("NotFoundError " + n); return store(st, t); } };
    later(() => t.check());
    return t;
  }
  function conn(d) {
    return { get version() { return d.version; }, get objectStoreNames() { return list(d.stores); }, close() { },
      createObjectStore(n, o) { const st = { keyPath: o && o.keyPath !== undefined ? o.keyPath : null, autoIncrement: !!(o && o.autoIncrement), indexes: new Map(), data: new Map() }; d.stores.set(n, st); return store(st, { mode: "versionchange" }); },
      transaction(ns, mode) { ns = [].concat(ns); if (!ns.length) throw new Error("InvalidAccessError"); return txn(d, mode || "readonly"); } };
  }
  return {
    _dbs: dbs,
    databases() { return Promise.resolve([...dbs.entries()].map(([name, d]) => ({ name, version: d.version }))); },
    deleteDatabase(name) { const r = { onsuccess: null, onerror: null, onblocked: null }; later(() => { dbs.delete(name); if (r.onsuccess) r.onsuccess(); }); return r; },
    open(name, version) {
      const r = { result: null, transaction: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      later(() => {
        const had = dbs.get(name), cur = had ? had.version : 0, want = version === undefined ? (cur || 1) : version;
        if (want < cur) { r.error = new Error("VersionError"); if (r.onerror) r.onerror(); return; }
        const d = had || { version: 0, stores: new Map() };
        if (want > cur) {
          let aborted = false; d.version = want; r.result = conn(d);
          r.transaction = { abort() { aborted = true; }, objectStore: (n) => store(d.stores.get(n), { mode: "versionchange" }) };
          if (r.onupgradeneeded) r.onupgradeneeded();
          if (aborted) { d.version = cur; r.error = new Error("AbortError"); if (r.onerror) r.onerror(); return; }
          dbs.set(name, d);
        }
        r.result = conn(d); if (r.onsuccess) r.onsuccess();
      });
      return r;
    }
  };
}
/* the Java side, as OriginMove keeps it */
function bridge(mode, staged) {
  const b = { staged: staged ? staged.slice() : [], back: null, ended: null, verified: null, why: null, beats: 0, stopped: 0 };
  b.finished = new Promise((res) => { b.res = res; });
  Object.assign(b, {
    mode: () => mode, begin() { b.staged = []; }, put(...e) { b.staged.push(e.map(String)); }, end(n) { b.ended = n; b.res(); },
    count: () => b.staged.length, entry: (i) => JSON.stringify(b.staged[i]), checkBegin() { b.back = []; }, check(...e) { b.back.push(e.map(String)); },
    verify(n) { b.verified = n; b.res(); }, fail(why) { b.why = why; b.res(); }, alive() { b.beats++; }
  });
  return b;
}
function origin() { return { localStorage: storage(), indexedDB: idb() }; }
async function run(o, b, noClock) {
  const ctx = { MeridianOriginMove: b, localStorage: o.localStorage, indexedDB: o.indexedDB, btoa, atob, Blob, File, setTimeout, Promise,
    MeridianClock: { every(s, fn) { fn(); return { stop() { b.stopped++; }, setEvery() { return this; } }; } } };
  if (noClock) delete ctx.MeridianClock;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  await b.finished;
  return b;
}
function seedOld(o) {
  o.localStorage.setItem("m-prefs", '{"theme":"oled"}');
  o.localStorage.setItem('quote"key', "line\nbreak \u2028 \u00fcn\u00ef \u20ac \ud83d\ude00");
  o.localStorage.setItem("", "empty key");
  const r = o.indexedDB.open("mchat-files", 1);
  return new Promise((res) => {
    r.onupgradeneeded = () => { r.result.createObjectStore("f"); };
    r.onsuccess = () => {
      const t = r.result.transaction("f", "readwrite"), s = t.objectStore("f");
      s.put("--- a.txt ---\nhello", "id1");
      s.put({ manifest: { a: 1 }, items: [{ x: "y" }], synced: 123 }, "__library__");
      s.put(new Uint8Array([0, 1, 2, 255]), "bin");
      s.put(new Blob([new Uint8Array([104, 105])], { type: "text/plain" }), "blob");
      s.put(new File([new Uint8Array([1, 2, 3])], "n.bin", { type: "application/octet-stream", lastModified: 42 }), "file");
      s.put(new Uint8Array([9, 8]).buffer, 7);
      t.oncomplete = () => {
        const q = o.indexedDB.open("other", 3);
        q.onupgradeneeded = () => { const os = q.result.createObjectStore("rows", { keyPath: "id", autoIncrement: true }); os.createIndex("by", "by", { unique: false }); };
        q.onsuccess = () => { const t2 = q.result.transaction("rows", "readwrite"); t2.objectStore("rows").put({ id: 5, by: "z" }); t2.oncomplete = res; };
      };
    };
  });
}
const rows = (o, db, st) => { const d = o.indexedDB._dbs.get(db); return d ? d.stores.get(st) : null; };
const bytes = async (b) => [...new Uint8Array(await b.arrayBuffer())].join(",");

(async function () {
  const old = origin(); await seedOld(old);
  const ex = await run(old, bridge("export"));
  ok(ex.why === null && ex.ended === ex.staged.length && ex.ended === 12, "export: every item and record is sent once and counted (3 items, 2 schemas, 7 records)", ex.why || ex.ended);
  ok(ex.staged.filter((e) => e[0] === "idb-schema").map((e) => e[1]).join() === "mchat-files,other", "export: each database's schema goes first");
  ok(old.indexedDB._dbs.size === 2 && old.localStorage.length === 3, "export: the old origin is only read (nothing added or removed)");

  const neu = origin();
  const im = await run(neu, bridge("import", ex.staged));
  ok(im.why === null && im.verified === ex.staged.length, "import: everything is written and read back", im.why || im.verified);
  ok(JSON.stringify(im.back) === JSON.stringify(ex.staged), "import: what is read back is exactly what was exported (what Java hashes and compares)");
  ok(JSON.stringify([...neu.localStorage._m].sort()) === JSON.stringify([...old.localStorage._m].sort()), "localStorage arrives with quotes, newlines, U+2028 and emoji intact");
  ok(neu.localStorage.getItem("") === "empty key" && neu.localStorage.length === 3, "an empty key and the item count arrive");
  const f = rows(neu, "mchat-files", "f");
  ok(neu.indexedDB._dbs.get("mchat-files").version === 1 && f && f.keyPath === null, "mchat-files arrives at version 1 with store f, so chat-kit's open(\"mchat-files\", 1) needs no upgrade");
  ok(f.data.get('"id1"')[1] === "--- a.txt ---\nhello" && JSON.stringify(f.data.get('"__library__"')[1]) === '{"manifest":{"a":1},"items":[{"x":"y"}],"synced":123}', "text and JSON records arrive equal");
  const bin = f.data.get('"bin"')[1], blob = f.data.get('"blob"')[1], file = f.data.get('"file"')[1], ab = f.data.get("7")[1];
  ok(Object.prototype.toString.call(bin) === "[object Uint8Array]" && [...bin].join() === "0,1,2,255", "a Uint8Array arrives as a Uint8Array with its bytes");
  ok(blob instanceof Blob && blob.type === "text/plain" && (await bytes(blob)) === "104,105", "a Blob arrives with its type and bytes");
  ok(file instanceof File && file.name === "n.bin" && file.lastModified === 42 && (await bytes(file)) === "1,2,3", "a File arrives with its name, date and bytes");
  ok(Object.prototype.toString.call(ab) === "[object ArrayBuffer]" && [...new Uint8Array(ab)].join() === "9,8" && f.data.has("7"), "an ArrayBuffer under a number key arrives");
  const other = rows(neu, "other", "rows");
  ok(neu.indexedDB._dbs.get("other").version === 3 && other.keyPath === "id" && other.autoIncrement && other.indexes.get("by").keyPath === "by" && other.data.get("5")[1].by === "z", "a database with a key path, auto increment and an index arrives at its version");

  const again = await run(neu, bridge("import", ex.staged));
  ok(again.why === null && again.verified === ex.staged.length && JSON.stringify(again.back) === JSON.stringify(ex.staged), "import a second time (after a crash): same result, nothing doubled");

  ok(again.beats > 0 && again.stopped === 1 && ex.stopped === 1, "the page says alive() while it works and stops once it is done");

  /* an earlier import was abandoned (the app ran on file:// again and the user changed data there): the new origin still
     holds that import's items and a database the old origin no longer has; they must not survive the next import */
  const left = origin(); left.localStorage.setItem("m-prefs", "stale"); left.localStorage.setItem("gone", "x");
  await new Promise((res) => { const r = left.indexedDB.open("dropped", 1); r.onupgradeneeded = () => r.result.createObjectStore("s"); r.onsuccess = res; });
  const fresh = await run(left, bridge("import", ex.staged));
  ok(fresh.why === null && fresh.verified === ex.staged.length && JSON.stringify(fresh.back) === JSON.stringify(ex.staged), "import empties the new origin first: what an abandoned import left is gone, the read-back is exactly the staging", fresh.why || JSON.stringify(fresh.back && fresh.back.slice(0, 2)));
  ok(left.localStorage.getItem("gone") === null && !left.indexedDB._dbs.has("dropped") && left.localStorage.getItem("m-prefs") === '{"theme":"oled"}', "stale items and databases are removed, current values win");

  const bad = origin(); bad.localStorage.setItem("k", "v");
  await new Promise((res) => { const r = bad.indexedDB.open("mchat-files", 1); r.onupgradeneeded = () => r.result.createObjectStore("f"); r.onsuccess = () => { const t = r.result.transaction("f", "readwrite"); t.objectStore("f").put({ when: new Date(0) }, "d"); t.oncomplete = res; }; });
  const no = await run(bad, bridge("export"));
  ok(no.ended === null && /cannot be moved/.test(no.why || ""), "a value that cannot move (a Date) stops the export: Java hears fail, never end", no.why);

  const empty = await run(origin(), bridge("export"));
  ok(empty.why === null && empty.ended === 0, "an origin with nothing saved exports 0 entries");
  const none = origin(); await run(none, bridge("export"));
  ok(none.indexedDB._dbs.size === 0, "the export never creates a database the old page did not have");

  const bare = await run(old, bridge("export"), true);
  ok(bare.why === null && bare.ended === ex.ended, "without the clock the move still runs to its end: the page never stands silent", bare.why || bare.ended);

  const stray = await run(origin(), bridge("later"));
  ok(/unknown move step/.test(stray.why || ""), "an unknown step is reported as a failure");

  const java = read("front/shell/src/android/java/meridian/front/shell/AssetOrigin.java");
  ok(/PAGE = "meridian-origin-move\.html"/.test(java) && /<script src="meridian-origin-move\.js"><\/script>/.test(read("front/shell/web/meridian-origin-move.html")) && /setAllowFileAccess\(false\)/.test(java) && /if \(move\.settled\(\) == OriginMove\.Step\.DONE\) \{ open\(w\); return; \}/.test(java), "AssetOrigin runs this page and turns file access off only after the move is done");
  ok(/MIXED_CONTENT_NEVER_ALLOW/.test(java) && !/MIXED_CONTENT_ALWAYS_ALLOW|COMPATIBILITY_MODE/.test(java), "https pages load no http content (loopback is not mixed content)");
  ok(/if \(move\.abandon\(\) == OriginMove\.Step\.DONE\) \{/.test(java) && !/exportFailed/.test(java), "a failure abandons the move, and a move already done opens the asset origin instead of file://");
  ok(/private static OriginMove move;/.test(java) && /if \(running != null\) \{ running\.stop\(\); running = null; \}/.test(java) && /if \(gone\(\)\) \{ move\.abandon\(\); stop\(\); return; \}/.test(java), "one move per process; a new load ends the move of an activity that is gone");
  ok(/@JavascriptInterface public void alive\(\) \{ run\.touch\(\); \}/.test(java), "the bridge takes the page's alive() for the stall watch");
  for (const app of ["chat", "core", "gaming", "parallel", "nullcloud"])
  { const a = JSON.parse(read("front/" + app + "/web/assets.json"));
    ok(a.www["meridian-origin-move.js"] === "front/shell/web/meridian-origin-move.js" && a.www["meridian-origin-move.html"] === "front/shell/web/meridian-origin-move.html" && a.lazy["meridian-origin-move.js"] === "meridian-origin-move.html", app + " ships the move page and its script"); }
  /* 2026-12-25: Chat, Gaming and NullCloud did not carry meridian-clock.js, so the page stood 30 s at every start and never moved */
  const loads = [...read("front/shell/web/meridian-origin-move.html").matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  for (const app of ["chat", "core", "gaming", "parallel", "nullcloud"]) {
    const w = JSON.parse(read("front/" + app + "/web/assets.json")).www, miss = loads.filter((f) => !w[f]);
    ok(loads.length === 2 && !miss.length, app + " carries every script the move page loads", miss.join(", "));
  }
  for (const p of ["front/shell/src/android/java/com/meridian/shell/MainActivity.java", "front/core/src/android/java/com/meridian/core/CoreActivity.java"]) {
    const s = read(p);
    ok(/AssetOrigin\.serve\(/.test(s) && /AssetOrigin\.load\(this, web\)/.test(s) && !/loadUrl\("file:/.test(s), path.basename(p) + " serves the asset origin and loads through AssetOrigin");
  }
  const net = read("phone/net-switch/web/meridian-net.js");
  ok(/u\.origin === W\.location\.origin/.test(net) && /appassets\.androidplatform\.net/.test(net), "net switch: the page's own origin (now appassets) counts as local");
  const moveHtml = read("front/shell/web/meridian-origin-move.html");
  ok(!/background\s*:\s*#000\b/i.test(moveHtml) && /storage upgrade|local app storage/i.test(moveHtml) && /meridian-origin-move\.js/.test(moveHtml),
    "meridian-origin-move.html renders a clearly labeled Meridian storage-upgrade card (not bare #000)", moveHtml.slice(0, 220));
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
