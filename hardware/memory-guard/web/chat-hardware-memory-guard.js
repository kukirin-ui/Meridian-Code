/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* Free RAM before a model loads: Core's helper asks Android to drop background apps (hardware/task-killer, MeridianStopApps). */
function meshFreeRam() {
  if (!meshTune().freeRam || !window.MeridianStopApps || !MeridianCap.has("shell")) return false;
  MeridianStopApps.run({ how: "kill", running: false, what: "Free RAM" });
  return true;
}
/* Release RAM: the same, on the owner's tap; the toast shows how much came back (Core's readings before and after). */
function releaseRam() {
  if (!window.MeridianStopApps || !MeridianCap.has("shell")) { toast("Release RAM needs Meridian Core running (open Core, start the helper)."); return; }
  toast("Releasing RAM…"); haptic();
  MeridianStopApps.run({ how: "kill", running: false, what: "Release RAM" }).then(function (r) { toast(r.msg); if (xsheet === "phone") paint(); });
}
