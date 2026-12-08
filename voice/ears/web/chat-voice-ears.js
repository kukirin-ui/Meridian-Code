/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

function coreEars() { return !!(window.MeridianVoice && MeridianVoice.listen && window.MeridianData && typeof MeridianData.auralis === "function"); }
function coreHeard(text, err) {
  voiceCore = false; listening = false;
  if (text) { draft = (voiceBase ? voiceBase + " " : "") + text; voiceBase = draft; }
  else toast(err ? "Not heard: " + String(err).slice(0, 90) : "Nothing heard");
  paint();
}
function toCoreEars() {
  if (!listening || voiceHeard || voiceCore || !coreEars()) return;
  try { MeridianPhone.stopMeshListen(); } catch (e) { }
  voiceCore = true; toast("Listening with Aurora's ears (Meridian Core): speak, then pause");
  const st = MeridianVoice.listen(coreHeard);
  if (st === "idle") voiceCore = false;
  paint();
}
function startVoice() {
  voiceBase = (draft || "").trim(); listening = true; voiceHeard = false; voiceCore = false; clearTimeout(voiceT);
  try { MeridianPhone.startMeshListen(); voiceT = setTimeout(toCoreEars, 6000); }
  catch (e) { if (coreEars()) { voiceT = 0; toCoreEars(); } else { listening = false; toast("Voice is not available"); } }
  paint();
}
function stopVoice() {
  clearTimeout(voiceT);
  if (voiceCore) { MeridianVoice.listen(coreHeard); return; }   /* Core's ears: this tap ends the sentence, coreHeard takes it */
  listening = false; try { MeridianPhone.stopMeshListen(); } catch (e) {} paint();
}
