/* Meridian: the one-time move of the pages' saved data from the old file:// origin to https://appassets.androidplatform.net.
   Run only by the move page AssetOrigin.java shows before the app's own page (never by index.html).
   window.MeridianOriginMove (AssetOrigin.Bridge, OriginMove.java) says which side this is:
     "export"  on file://: every localStorage item and every IndexedDB database (schema, then records) goes to Java,
               which stages it with its SHA-256;
     "import"  on https: this origin is emptied first (what an earlier, abandoned import left must not mix in), the
               staged entries are written, then everything is read back and sent to Java, which compares counts and
               hashes before the WebView's file access goes off.
   While it works the page calls alive() every few seconds, so Java's stall watch only fires when the page is stuck.
   Values move as text that turns back into the same value: strings, JSON data, Blob/File, ArrayBuffer and typed arrays.
   Any other value stops the move; the app then stays on the old origin with nothing lost.  Meridian is free software under the GNU GPL-3.0-or-later (LICENSE). */
(function (W) {
  "use strict";
  var B = W.MeridianOriginMove, IDB = W.indexedDB;
  if (!B) return;

  function tag(v) { return Object.prototype.toString.call(v).slice(8, -1); }
  function b64(u8) { var s = "", i, n = 0x8000; for (i = 0; i < u8.length; i += n) s += String.fromCharCode.apply(null, u8.subarray(i, i + n)); return W.btoa(s); }
  function unb64(s) { var b = W.atob(s), u = new Uint8Array(b.length), i; for (i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  /* JSON-safe data only: what JSON.parse(JSON.stringify(v)) gives back unchanged */
  function plain(v, depth) {
    if (depth > 200) return false;
    if (v === null || typeof v === "string" || typeof v === "boolean") return true;
    if (typeof v === "number") return isFinite(v) && !(v === 0 && 1 / v < 0);
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) if (!(i in v) || !plain(v[i], depth + 1)) return false; return true; }
    if (typeof v !== "object" || tag(v) !== "Object") return false;
    var p = Object.getPrototypeOf(v);
    if (p !== null && Object.getPrototypeOf(p) !== null) return false;
    return Object.keys(v).every(function (k) { return plain(v[k], depth + 1); });
  }
  function enc(v) {
    if (typeof v === "string") return Promise.resolve("s" + v);
    var t = tag(v);
    if (t === "Blob" || t === "File") return v.arrayBuffer().then(function (ab) {
      var o = { type: v.type, data: b64(new Uint8Array(ab)) };
      if (t === "File") { o.name = v.name; o.lastModified = v.lastModified; }
      return (t === "File" ? "F" : "B") + JSON.stringify(o);
    });
    if (t === "ArrayBuffer") return Promise.resolve("A" + b64(new Uint8Array(v)));
    if (ArrayBuffer.isView(v) && t !== "DataView") return Promise.resolve("V" + JSON.stringify({ type: t, data: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) }));
    if (plain(v, 0)) return Promise.resolve("J" + JSON.stringify(v));
    return Promise.reject(new Error("a saved " + t + " value cannot be moved"));
  }
  var VIEW = /^(Int8|Uint8|Uint8Clamped|Int16|Uint16|Int32|Uint32|Float32|Float64|BigInt64|BigUint64)Array$/;
  function dec(s) {
    var k = s.charAt(0), r = s.slice(1), o, u;
    if (k === "s") return r;
    if (k === "J") return JSON.parse(r);
    if (k === "A") return unb64(r).buffer;
    if (k === "V") { o = JSON.parse(r); if (!VIEW.test(o.type)) throw new Error("unknown array type " + o.type); u = unb64(o.data); return new W[o.type](u.buffer, 0, u.byteLength / W[o.type].BYTES_PER_ELEMENT); }
    if (k === "B") { o = JSON.parse(r); return new W.Blob([unb64(o.data)], { type: o.type }); }
    if (k === "F") { o = JSON.parse(r); return new W.File([unb64(o.data)], o.name, { type: o.type, lastModified: o.lastModified }); }
    throw new Error("unknown value kind " + k);
  }
  function simpleKey(x) { return typeof x === "string" || (typeof x === "number" && isFinite(x)); }
  function keyText(k) {
    if (simpleKey(k) || (Array.isArray(k) && k.every(simpleKey))) return JSON.stringify(k);
    throw new Error("an IndexedDB key that is not text or a number cannot be moved");
  }
  function finished(t) {
    return new Promise(function (ok, no) {
      t.oncomplete = function () { ok(); };
      t.onerror = t.onabort = function () { no(t.error || new Error("an IndexedDB transaction failed")); };
    });
  }
  /* schema null: open a database that exists, never create one; else open (and create what is missing) at its version */
  function open(name, schema) {
    return new Promise(function (ok, no) {
      var r = schema ? IDB.open(name, schema.version) : IDB.open(name);
      r.onupgradeneeded = function () {
        if (!schema) { r.transaction.abort(); return; }
        var db = r.result;
        schema.stores.forEach(function (s) {
          var os = db.objectStoreNames.contains(s.name) ? r.transaction.objectStore(s.name) : db.createObjectStore(s.name, { keyPath: s.keyPath, autoIncrement: s.autoIncrement });
          s.indexes.forEach(function (x) { if (!os.indexNames.contains(x.name)) os.createIndex(x.name, x.keyPath, { unique: x.unique, multiEntry: x.multiEntry }); });
        });
      };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { no(r.error || new Error("cannot open " + name)); };
      r.onblocked = function () { no(new Error(name + " is held open")); };
    });
  }
  function serial(list, f) { return list.reduce(function (p, x, i) { return p.then(function () { return f(x, i); }); }, Promise.resolve()); }

  /* Batch synchronous Java bridge crossings. Keep payloads below 48 KiB and at most 32 entries. */
  function batched(send) {
    var pending = [], size = 2;
    function flush() {
      if (!pending.length) return;
      var json = JSON.stringify(pending);
      pending = []; size = 2;
      send(json);
    }
    function add(kind, store, key, value) {
      var row = [kind, store, key, value], n = JSON.stringify(row).length + 1;
      if (pending.length && (pending.length >= 32 || size + n > 48 * 1024)) flush();
      pending.push(row); size += n;
      if (pending.length >= 32 || size >= 48 * 1024) flush();
    }
    add.flush = flush;
    return add;
  }

  /* everything this origin holds, in a fixed order, each entry once through send(kind, store, key, value); -> how many */
  function collect(send) {
    var n = 0, ls = W.localStorage, keys = [], i;
    for (i = 0; i < ls.length; i++) keys.push(ls.key(i));
    keys.sort().forEach(function (k) { send("ls", "", k, ls.getItem(k)); n++; });
    if (!IDB || typeof IDB.databases !== "function") return Promise.reject(new Error("this WebView cannot list its IndexedDB databases"));
    return IDB.databases().then(function (list) {
      var names = list.map(function (d) { return d.name; }).filter(function (x) { return typeof x === "string" && x; }).sort();
      return serial(names, one);
    }).then(function () { return n; });
    function one(name) {
      return open(name, null).then(function (db) {
        var stores = Array.prototype.slice.call(db.objectStoreNames).sort(), schema = { version: db.version, stores: [] }, rows = [];
        if (!stores.length) { db.close(); send("idb-schema", name, "", JSON.stringify(schema)); n++; return; }
        var t = db.transaction(stores, "readonly");
        stores.forEach(function (s) {
          var os = t.objectStore(s), row = { store: s, keys: null, values: null };
          schema.stores.push({ name: s, keyPath: os.keyPath, autoIncrement: os.autoIncrement, indexes: Array.prototype.slice.call(os.indexNames).sort().map(function (x) {
            var ix = os.index(x); return { name: x, keyPath: ix.keyPath, unique: ix.unique, multiEntry: ix.multiEntry };
          }) });
          var kr = os.getAllKeys(), vr = os.getAll();
          kr.onsuccess = function () { row.keys = kr.result; };
          vr.onsuccess = function () { row.values = vr.result; };
          rows.push(row);
        });
        return finished(t).then(function () {
          db.close();
          send("idb-schema", name, "", JSON.stringify(schema)); n++;
          return serial(rows, function (row) {
            if (row.keys.length !== row.values.length) throw new Error(name + "/" + row.store + " changed while it was read");
            return serial(row.keys, function (key, j) {
              return enc(row.values[j]).then(function (v) { send("idb", JSON.stringify([name, row.store]), keyText(key), v); n++; });
            });
          });
        });
      });
    }
  }

  /* this origin emptied: every localStorage item and every IndexedDB database */
  function wipe() {
    W.localStorage.clear();
    if (!IDB || typeof IDB.databases !== "function") return Promise.reject(new Error("this WebView cannot list its IndexedDB databases"));
    return IDB.databases().then(function (list) {
      return serial(list.map(function (d) { return d.name; }).filter(function (x) { return typeof x === "string" && x; }), function (name) {
        return new Promise(function (ok, no) {
          var r = IDB.deleteDatabase(name);
          r.onsuccess = function () { ok(); };
          r.onerror = function () { no(r.error || new Error("cannot delete " + name)); };
          r.onblocked = function () { no(new Error(name + " is held open")); };
        });
      });
    });
  }

  /* the staged entries into this origin: localStorage items, then each database at its version with its records */
  function load() {
    var all = [], n = B.count(), i;
    for (i = 0; i < n; i++) all.push(JSON.parse(B.entry(i)));
    all.forEach(function (e) { if (e[0] === "ls") W.localStorage.setItem(e[2], e[3]); });
    return serial(all.filter(function (e) { return e[0] === "idb-schema"; }), function (s) {
      var name = s[1], schema = JSON.parse(s[3]), keyPath = {};
      schema.stores.forEach(function (x) { keyPath[x.name] = x.keyPath; });
      var rows = all.filter(function (e) { return e[0] === "idb" && JSON.parse(e[1])[0] === name; }).map(function (e) {
        return { store: JSON.parse(e[1])[1], key: JSON.parse(e[2]), value: dec(e[3]) };
      });
      return open(name, schema).then(function (db) {
        if (!rows.length) { db.close(); return; }
        var touched = rows.map(function (r) { return r.store; }).filter(function (x, j, a) { return a.indexOf(x) === j; });
        var t = db.transaction(touched, "readwrite");
        rows.forEach(function (r) { var os = t.objectStore(r.store); if (keyPath[r.store] == null) os.put(r.value, r.key); else os.put(r.value); });
        return finished(t).then(function () { db.close(); });
      });
    });
  }

  /* without the clock the move still runs: every call to Java counts as a sign of life too. (Three apps did not carry
     meridian-clock.js: this line then threw, nobody was told, and the page stood for 30 s at every start) */
  var beat = W.MeridianClock ? W.MeridianClock.every(5, function () { try { B.alive(); } catch (x) { } }, { name: "shell.origin-move", hidden: true }) : null;
  function over() { if (beat) beat.stop(); }
  function say(e) { over(); try { B.fail(String(e && e.message || e)); } catch (x) { } }
  try {
    var mode = B.mode();
    if (mode === "export") {
      B.begin();
      var put = batched(function (json) { B.putBatch(json); });
      collect(put).then(function (n) { put.flush(); over(); B.end(n); }, say);
    } else if (mode === "import") {
      wipe().then(load).then(function () { B.checkBegin(); var check = batched(function (json) { B.checkBatch(json); });
      return collect(check).then(function (n) { check.flush(); return n; }); }).then(function (n) { over(); B.verify(n); }, say);
    } else say("unknown move step " + mode);
  } catch (e) { say(e); }
})(window);
