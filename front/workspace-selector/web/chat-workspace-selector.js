/* front/workspace-selector: the port the owner is working in (Chat): what he edits, and, once he picked one, whose model answers. */

/* the port parcel the owner works in, in the top bar's corner: a marker the owner switches by hand (Seat 1, Seat 2,
   the CPU build, the embedding model). Nothing changes it by itself; a backup answer does not. Tweaks › Ports
   marks that port. */
function workPort() {
  const P = (window.MeridianPorts && MeridianPorts.syncExtra && MeridianPorts.syncExtra()) || (window.MeridianPorts && MeridianPorts.PORTS) || [];
  if (P.some(function (x) { return x.port === Number(X.workPort); })) return Number(X.workPort);
  const main = window.MeridianBus && MeridianBus.named ? MeridianBus.named("main") : 0;
  return main || (P[0] && P[0].port) || 0;
}

/* The model the owner picked in the corner: { port, m, role } while he picked a port that has a chat model, else null and the
   router chooses. On the S26 (28 December) 8081 stood in the corner and 8080 answered. An embedding or reranking port has no
   chat model, so it is never one of these (askPorts). */
function askPorts() {
  const W = MeridianPage.need("chat.portwin");
  const P = (window.MeridianPorts && MeridianPorts.syncExtra && MeridianPorts.syncExtra()) || (window.MeridianPorts && MeridianPorts.PORTS) || [];
  return P.filter(function (x) { return !/^(embed|embedding|rerank|reranker|search)$/i.test(String(x.role || "")) && !(W && W.isSem && W.isSem(x.port)) && !/^(Embedding|Reranker)$/i.test(String(x.t || "").replace(/^Seat \d+ · /, "")); })
    .map(function (x) {
      const m = W && W.modelOf ? W.modelOf(x.port) : null, role = ROLE_KEYS.find(function (r) { return ROLES[r].port === x.port; }) || "";
      return { port: x.port, t: x.t, m: m && !m.missing ? m : null, role: x.port === MAIN_PORT ? "fixer" : role };
    });
}
function askPort() { return Number(X.workPort) ? askPorts().find(function (x) { return x.port === Number(X.workPort) && x.m; }) || null : null; }
MeridianPage.provide("chat.workport", function () { return workPort; });
