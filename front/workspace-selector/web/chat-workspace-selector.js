/* front/workspace-selector: the port the owner is working in (Chat). It changes what he edits, never where requests go. */

/* the port parcel the owner works in, in the top bar's corner: a marker the owner switches by hand (Seat 1, Seat 2,
   the CPU build, the embedding model). Nothing changes it by itself; a backup answer does not. Tweaks › Ports
   marks that port. */
function workPort() {
  const P = (window.MeridianPorts && MeridianPorts.syncExtra && MeridianPorts.syncExtra()) || (window.MeridianPorts && MeridianPorts.PORTS) || [];
  if (P.some(function (x) { return x.port === Number(X.workPort); })) return Number(X.workPort);
  const main = window.MeridianBus && MeridianBus.named ? MeridianBus.named("main") : 0;
  return main || (P[0] && P[0].port) || 0;
}

