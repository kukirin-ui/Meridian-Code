// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2277-2280 (SEAT1_DOWN)
/* 3.0.33 Seat 2 is Seat 1's backup (docs/ports.json models: chat is a chain 8080 -> 8081): when the Master on 8080 does
   not take the connection, the same turn goes once to Seat 2's model on 8081 with that model's own adapters and settings,
   and Chat says so. A server that answered with an error, or a turn the owner stopped, is not retried. */
const SEAT1_DOWN = /refused|failed to connect|couldn.t connect|unable to connect|no route to host|connection reset|ECONNREFUSED|not reachable/i;

// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 2281-2291 (coreAnswerNow)
function coreAnswerNow(req, who, cfg, lm) {
  return coreAnswerOnce(req, who, cfg, lm).then(function (res) {
    const base = String(req.baseUrl || "http://127.0.0.1:8080/v1");
    if (res.ok || res.stopped || req.noBackup || !/^http:\/\/(127\.0\.0\.1|localhost):8080\b/.test(base) || !SEAT1_DOWN.test(String(res.message || ""))) return res;
    const h = roleModel("helper"); if (!h || !pipeState().up.helper) return res;
    toast("Seat 1 is not answering; Seat 2 (" + h.name + ") answers.");
    return coreAnswerOnce(Object.assign({}, req, { baseUrl: "http://127.0.0.1:" + ROLES.helper.port + "/v1", model: h.name, noBackup: true }), who, cfg, h).then(function (r2) {
      if (r2.ok) r2.backup = h.name; return r2;
    });
  });
}
