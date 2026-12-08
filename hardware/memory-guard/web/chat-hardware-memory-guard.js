/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

/* Free RAM before a model loads: Core's shell helper asks Android to stop cached background apps. */
function meshFreeRam() {
  if (!meshTune().freeRam || !MeridianCap.has("shell")) return false;
  MeridianExec.run(FREE_RAM_CMD, "shell", function () { });
  return true;
}
/* Release RAM: Core's shell helper stops cached background apps; the card shows how much came back. */
function releaseRam() {
  const before = readPhone().memAvail;
  if (!MeridianCap.has("shell")) { toast("Release RAM needs Meridian Core running (open Core, start the helper)."); return; }
  toast("Releasing RAM…"); haptic();
  MeridianExec.run(FREE_RAM_CMD, "shell", function (r) {
    setTimeout(function () {
      const after = readPhone().memAvail, gain = Math.max(0, after - before);
      toast(r.ok ? "Released " + (gain / 1048576).toFixed(2) + " GB · " + (after / 1048576).toFixed(1) + " GB free" : "Core did not run the command" + (r.why ? ": " + r.why : "."));
      if (xsheet === "phone") paint();
    }, 1200);
  });
}
