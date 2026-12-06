// found: clean-meridian@26d29d4 apps/chat/web/chat.js lines 249-255 (workPort)
/* 3.0.33 the port parcel the owner works in, in the top bar's corner: a marker the owner switches by hand (8080 Master,
   8081 Worker, 8082 Seat 3, 8085 Embedding). Nothing changes it by itself; a backup answer does not. Tweaks › Ports
   marks that port. */
function workPort() {
  const P = (window.MeridianPorts && MeridianPorts.PORTS) || [];
  return P.some(function (x) { return x.port === Number(X.workPort); }) ? Number(X.workPort) : 8080;
}
