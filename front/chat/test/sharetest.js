/* Share → Meridian Chat and Share → Ask Aurora (ChatShare.java, chat-phone-files.js onShared, MeridianAurora.share):
   shared text lands in the message box and nothing is sent; Ask Aurora puts it in her field, or in Chat's box when she is
   off; files go through the attachment reader; the manifest offers both share targets.
   node tools/check/test_stations.js front/chat */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js"), body = K.body;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
(async function () {
  const a = K.app("chat");
  a.run("window.__toast = []; window.toast = function (m) { window.__toast.push(m); }; window.__sent = 0;");
  a.run("window.__meridianEvent({ type: 'share-text', text: 'https://example.com/article', subject: 'An article', aurora: false })");
  ok(a.run("draft") === "An article\nhttps://example.com/article", "shared text and its subject land in the message box", a.run("JSON.stringify(draft)"));
  ok(/Nothing is sent until you tap Send/.test(a.run("window.__toast.join('|')")), "a note says nothing is sent until Send");
  ok(a.run("typeof busy === 'undefined' || busy === false"), "nothing is sent: no turn started");
  a.run("window.__meridianEvent({ type: 'share-text', text: 'second line', subject: '', aurora: false })");
  ok(a.run("draft") === "An article\nhttps://example.com/article\nsecond line", "a second share is added below, not over, what was typed");
  a.run("draft = ''; window.__meridianEvent({ type: 'share-text', text: 'Title in text', subject: 'Title', aurora: false })");
  ok(a.run("draft") === "Title in text", "a subject already in the text is not repeated");
  a.run("draft = ''; window.__toast = []; window.__meridianEvent({ type: 'share-text', text: '', subject: '', aurora: false, skipped: 3 })");
  ok(a.run("draft") === "" && /3 more files were not taken: at most 10/.test(a.run("window.__toast.join('|')")), "past 10 files it says how many were not taken");
  a.run("window.__au = []; window.MeridianAurora = window.MeridianAurora || {}; var __s = MeridianAurora.share; MeridianAurora.share = function (t, f) { window.__au.push([t, f]); };");
  a.run("draft = ''; window.__meridianEvent({ type: 'share-text', text: 'what is this?', subject: '', aurora: true })");
  ok(a.run("JSON.stringify(window.__au)") === '[["what is this?",0]]' && a.run("draft") === "", "Ask Aurora gives the text to Aurora, not the message box", a.run("JSON.stringify(window.__au)"));
  a.run("delete MeridianAurora.share; window.__meridianEvent({ type: 'share-text', text: 'fallback', subject: '', aurora: true })");
  ok(a.run("draft") === "fallback", "with Aurora off the text still lands in Chat's message box");

  const mf = read("front/chat/src/android/AndroidManifest.xml");
  ok(/action\.SEND"\/>[\s\S]*?mimeType="text\/plain"[\s\S]*?mimeType="image\/\*"[\s\S]*?mimeType="\*\/\*"/.test(mf) && /action\.SEND_MULTIPLE"/.test(mf), "Chat takes SEND (text, pictures, files) and SEND_MULTIPLE");
  ok(/<activity-alias android:name="com\.meridian\.shell\.AskAurora" android:targetActivity="com\.meridian\.shell\.MainActivity" android:label="Ask Aurora" android:exported="true">[\s\S]*?action\.SEND"\/>[\s\S]*?text\/plain[\s\S]*?<\/activity-alias>/.test(mf),
    "Ask Aurora is a share target for text");
  const j = read("front/chat/src/android/java/meridian/front/chat/ChatShare.java");
  ok(/MAX_FILES = 10/.test(j) && /files\.readShared\(u\)/.test(j) && /in\.setAction\(Intent\.ACTION_MAIN\)/.test(j) && !/http|URL|Socket/.test(j.replace(/\/\*[\s\S]*?\*\//g, "")),
    "files go through the 10 MB attachment reader, at most 10, the share is delivered once, and no network is used");
  ok(/LinkedHashSet<Uri>/.test(j) && /item instanceof Uri/.test(j) && /addUri\(unique, \(Uri\) item\)/.test(j) && /addUri\(unique, clip\.getItemAt\(i\)\.getUri\(\)\)/.test(j),
    "EXTRA_STREAM and ClipData are merged, non-URI extras ignored, and duplicates removed");
  ok(/Could not read shared stream list/.test(j) && /Could not read shared clip data/.test(j),
    "a malformed stream parcel does not prevent independent ClipData processing");
  ok(/getCharSequenceExtra\(key\)/.test(j) && /MAX_SHARED_TEXT = 100000/.test(j),
    "shared text and subject accept CharSequence and are capped before String materialization");
  ok(/"content"\.equalsIgnoreCase\(uri\.getScheme\(\)\)/.test(j) && /uri\.getAuthority\(\) == null/.test(j),
    "only content-provider URIs with an authority are accepted; file paths are not reinterpreted");
  ok(/new ChatShare\(act, m\.page, files\)/.test(read("front/chat/src/android/java/meridian/front/chat/ChatShell.java")) && /share\.deliver\(\)/.test(read("front/chat/src/android/java/meridian/front/chat/ChatShell.java")),
    "Chat's shell delivers a share at start and when Chat is already open");
  ok(/for \(Uri u : take\) files\.readShared\(u\)/.test(j) && !/new Thread\(/.test(j), "shared attachments are handed directly to the bounded FilesBridge queue");
  const destroy = body(read("front/chat/src/android/java/meridian/front/chat/ChatShell.java"), "public void destroy(Activity act, WebView web)");
  ok(/s = sessions\.remove\(act\)/.test(destroy) && /s\.files\.close\(\)/.test(destroy) && /s\.ears\.destroyed\(\)/.test(destroy) && /s\.deck\.close\(\)/.test(destroy),
    "Chat closes the destroyed screen's own FilesBridge, ears and deck, never a newer screen's");
  ok(/MeridianShare\.ready\(\)/.test(read("front/chat/web/chat-main.js")) && /ev\.type === "share-text"/.test(read("front/chat/web/chat-main.js")), "the page asks for the share once it is ready");
  for (const app of ["chat", "parallel", "gaming", "nullcloud", "core"])
    ok(!/READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE|READ_MEDIA_/.test(read("front/" + app + "/src/android/AndroidManifest.xml")), app + " asks for no broad storage permission");
  ok(/android\.provider\.action\.PICK_IMAGES/.test(read("phone/files/src/android/java/meridian/phone/files/FilesBridge.java")) && /SDK_INT >= 33/.test(read("phone/files/src/android/java/meridian/phone/files/FilesBridge.java")), "a picture comes from Android's photo picker on Android 13+");
  ok(/private boolean pageReady/.test(j) && /pageReady = true;[\s\S]*?deliver\(\)/.test(j) && /if \(!pageReady\) return;/.test(j), "an intent received before the page is ready stays pending instead of being consumed");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
