/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* Release RAM: the same, on the owner's tap; the toast shows how much came back (Core's readings before and after). */
function releaseRam() {
  if (!window.MeridianStopApps || !MeridianCap.has("shell")) { toast("Release RAM needs Meridian Core running (open Core, start the helper)."); return; }
  toast("Releasing RAM…"); haptic();
  MeridianStopApps.run({ how: "kill", running: false, what: "Release RAM" }).then(function (r) {
    /* then what still runs hands its RAM over to the virtual RAM; nothing more is closed */
    return MeridianStopApps.move(999999).then(function (v) { toast(v.ok && v.n ? r.msg.replace(/ · .*$/, "") + ". " + v.msg : r.msg); if (xsheet === "phone") paint(); });
  });
}
