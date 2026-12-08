/* Meridian Peer Mesh state core (transport/authentication adapters are deliberately external).
   Provides protocol negotiation, challenge consumption, monotonic heartbeat sequencing,
   leases and deterministic failover. It does NOT perform cryptographic verification. */
(function (W) {
  "use strict";
  if (W.MeridianPeerMeshState) return;
  function create(opts) {
    opts = opts || {};
    var nodeId = String(opts.nodeId || "").trim(), protocol = Number(opts.protocolVersion || 1), leaseMs = Math.max(1000, Number(opts.leaseMs || 15000)), priority = Number(opts.priority || 0), now = opts.now || Date.now;
    if (!nodeId || nodeId.length > 128 || !Number.isInteger(protocol) || protocol < 1) throw new Error("invalid local peer identity/protocol");
    var peers = Object.create(null), challenges = Object.create(null), consumed = Object.create(null);
    function safeId(id) { id = String(id || "").trim(); return id && id.length <= 128 && id !== nodeId ? id : ""; }
    function beginHandshake(id, challenge) {
      id = safeId(id); challenge = String(challenge || "");
      if (!id || !challenge || challenge.length > 256 || consumed[challenge]) return false;
      challenges[id] = { challenge: challenge, at: now() }; return true;
    }
    function completeHandshake(msg, verify) {
      if (!msg || !safeId(msg.nodeId) || typeof msg.challenge !== "string" || !Number.isInteger(msg.protocolVersion) || !Number.isFinite(msg.priority)) return { ok: false, reason: "malformed handshake" };
      var id = msg.nodeId, pending = challenges[id];
      if (!pending || pending.challenge !== msg.challenge || consumed[msg.challenge]) return { ok: false, reason: "challenge mismatch or replay" };
      if (Math.abs(now() - pending.at) > leaseMs) { delete challenges[id]; return { ok: false, reason: "challenge expired" }; }
      if (msg.protocolVersion !== protocol) { delete challenges[id]; return { ok: false, reason: "protocol mismatch" }; }
      if (typeof verify !== "function" || verify(msg) !== true) { delete challenges[id]; return { ok: false, reason: "authentication not verified" }; }
      consumed[msg.challenge] = true; delete challenges[id];
      peers[id] = { nodeId: id, priority: msg.priority, protocolVersion: protocol, state: "ONLINE", lastSeen: now(), leaseUntil: now() + leaseMs, seq: 0, capabilities: Array.isArray(msg.capabilities) ? msg.capabilities.filter(function (c) { return typeof c === "string" && c.length <= 64; }).slice(0, 64) : [] };
      return { ok: true, peer: id, leaseUntil: peers[id].leaseUntil };
    }
    function heartbeat(id, seq, at) {
      id = safeId(id); var p = peers[id];
      if (!p || p.state !== "ONLINE") return { ok: false, reason: "peer not active" };
      if (!Number.isInteger(seq) || seq <= p.seq) return { ok: false, reason: "stale or replayed heartbeat" };
      at = Number(at == null ? now() : at);
      if (!Number.isFinite(at) || at > now() + 5000 || at < p.lastSeen - leaseMs) return { ok: false, reason: "invalid heartbeat time" };
      p.seq = seq; p.lastSeen = now(); p.leaseUntil = p.lastSeen + leaseMs; return { ok: true, leaseUntil: p.leaseUntil };
    }
    function expire() { var expired = []; Object.keys(peers).forEach(function (id) { var p = peers[id]; if (p.state === "ONLINE" && now() >= p.leaseUntil) { p.state = "OFFLINE"; expired.push(id); } }); Object.keys(challenges).forEach(function (id) { if (now() - challenges[id].at > leaseMs) delete challenges[id]; }); return expired; }
    function leader() { expire(); var active = Object.keys(peers).map(function (id) { return peers[id]; }).filter(function (p) { return p.state === "ONLINE"; }); active.push({ nodeId: nodeId, priority: priority, state: "ONLINE" }); active.sort(function (a, b) { return b.priority - a.priority || a.nodeId.localeCompare(b.nodeId); }); return active.length ? active[0].nodeId : null; }
    function snapshot() { expire(); return Object.keys(peers).sort().map(function (id) { var p = peers[id]; return { nodeId: id, priority: p.priority, protocolVersion: p.protocolVersion, state: p.state, lastSeen: p.lastSeen, leaseUntil: p.leaseUntil, seq: p.seq, capabilities: p.capabilities.slice() }; }); }
    return { beginHandshake: beginHandshake, completeHandshake: completeHandshake, heartbeat: heartbeat, expire: expire, leader: leader, snapshot: snapshot, config: { nodeId: nodeId, protocolVersion: protocol, leaseMs: leaseMs, priority: priority } };
  }
  W.MeridianPeerMeshState = { create: create };
})(window);
