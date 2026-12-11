/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

let listening = false;
let voiceBase = "";
/* 3.0.15: the phone's speech service (Android's SpeechRecognizer) is tried first, as before; when it gives no word within
   6 s (none on the phone, turned off, or it ended silently: then the button only showed "Listening…"), Chat hands the
   microphone to Aurora's ears in Core (MeridianVoice: one engine for the family), and says so. */
let voiceHeard = false, voiceT = 0, voiceCore = false;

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
