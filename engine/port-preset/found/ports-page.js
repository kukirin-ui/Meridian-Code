// found: clean-meridian@5cc46d7 apps/chat/web/ports-page.js lines 32-40 (PORTS)
  var PORTS = [
    { port: 8080, role: "master", t: "Seat 1 · Master", d: "The MoE or any model, in real RAM. Its file is mapped (mmap), never locked, so the experts stay in the file and come in as needed." },
    { port: 8081, role: "worker", t: "Seat 2 · Worker and backup", d: "Doctor, Fixer, code and Labs while it waits; Seat 1's backup when Seat 1 is down." },
    { port: 8082, role: "seat3", t: "Seat 3", d: "A helper or judge next to the search model." },
    /* 3.0.37 search by meaning is one system on two closed ports: 8085 turns text into vectors (Core starts it with 8086,
       the search), 8089 puts the cards the vectors found in order (8086 wakes it on the first search and lets it sleep) */
    { port: 8085, role: "embed", t: "Embedding", d: "Turns text into vectors, so cards are found by meaning; 8086 searches with it." },
    { port: 8089, role: "rerank", t: "Reranker", d: "Puts the cards the vectors found in order; 8086 wakes it on the first search." }
  ];

// found: clean-meridian@5cc46d7 apps/chat/web/ports-page.js lines 89-89 (DEF)
  var DEF = { 8080: "gpu", 8081: "gpu", 8082: "cpu", 8085: "cpu", 8089: "cpu" };

// found: clean-meridian@5cc46d7 apps/chat/web/ports-page.js lines 43-54 (syncExtra)
  function syncExtra() {
    var x = xs(), want = x && Array.isArray(x.extraPorts) ? x.extraPorts : [];
    for (var i = PORTS.length - 1; i >= 0; i--) if (PORTS[i].extra && !want.some(function (w) { return Number(w.port) === PORTS[i].port; })) PORTS.splice(i, 1);
    want.forEach(function (w) {
      var n = Number(w.port); if (!(n >= 1024 && n <= 65535)) return;
      var have = PORTS.find(function (p) { return p.port === n; });
      if (!have) PORTS.push(have = { port: n, extra: true });
      if (have.extra) { have.role = ROLE_T[w.role] ? w.role : "chat"; have.t = String(w.name || "").trim() || ROLE_T[have.role]; have.d = "Added by you: " + ROLE_T[have.role].toLowerCase() + "."; }
    });
    PORTS.sort(function (a, b) { return a.port - b.port; });
    return PORTS;
  }

// found: clean-meridian@5cc46d7 apps/chat/web/ports-page.js lines 55-63 (addPort)
  function addPort(port, role, name, preset) {
    var x = xs(), n = Number(port); if (!x) return "Chat's settings are not ready.";
    if (!(n >= 1024 && n <= 65535)) return "A port is a number from 1024 to 65535.";
    syncExtra(); if (PORTS.some(function (p) { return p.port === n; })) return "Port " + n + " is already there.";
    if (!Array.isArray(x.extraPorts)) x.extraPorts = [];
    x.extraPorts.push({ port: n, role: ROLE_T[role] ? role : "chat", name: String(name || "").slice(0, 40) });
    if (preset) { if (!x.portBuild || typeof x.portBuild !== "object") x.portBuild = {}; x.portBuild[n] = preset; }
    try { saveX(); } catch (e) {} syncExtra(); return "";
  }

// found: clean-meridian@5cc46d7 apps/chat/web/ports-page.js lines 64-69 (removePort)
  function removePort(port) {
    var x = xs(), n = Number(port); if (!x || !Array.isArray(x.extraPorts)) return;
    x.extraPorts = x.extraPorts.filter(function (w) { return Number(w.port) !== n; });
    if (x.portBuild) delete x.portBuild[n];
    try { saveX(); } catch (e) {} syncExtra();
  }

// found: clean-meridian@5cc46d7 apps/chat/web/ports-page.js lines 70-70 (nextFree)
  function nextFree() { syncExtra(); for (var n = 8083; n < 8200; n++) if (!PORTS.some(function (p) { return p.port === n; })) return n; return 8200; }

// found: clean-meridian@5cc46d7 apps/chat/web/ports-page.js lines 74-74 (known)
  function known(p) { syncExtra(); return PORTS.some(function (x) { return x.port === Number(p); }); }
