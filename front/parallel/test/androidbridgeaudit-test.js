"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { body } = require("../../../tools/check/testkit.js");

const root = path.resolve(__dirname, "../../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const phone = read("front/parallel/src/android/java/com/meridian/shell/ParallelPhone.java");
const shell = read("front/parallel/src/android/java/meridian/front/parallel/ParallelShell.java");
const platforms = read("front/parallel/src/android/java/com/meridian/shell/Platforms.java");
const termuxBridge = read("phone/termux-jobs/src/android/java/meridian/phone/termuxjobs/TermuxBridge.java");

let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  checks++;
}

const destroyBody = body(shell, "public void destroy(Activity act, WebView web)");
check(/sessions\.remove\(act\)/.test(destroyBody) && /s\.phone\.destroyed\(\)/.test(destroyBody) && /s\.ears\.destroyed\(\)/.test(destroyBody),
  "ParallelShell releases the destroyed screen's own phone bridge and ears");
check(/public void destroyed\(\)[\s\S]*?ttsGeneration\+\+;[\s\S]*?pendingSpeech = "";[\s\S]*?old\.stop\(\)[\s\S]*?old\.shutdown\(\)[\s\S]*?tts = null;/.test(phone),
  "ParallelPhone shuts down TTS and drops pending bridge state");
check(/pendingSpeech = line;[\s\S]*?new TextToSpeech[\s\S]*?generation != ttsGeneration[\s\S]*?ttsReady = true;/.test(phone),
  "TTS requests are queued until initialization and stale callbacks are ignored");
check(/if \(status != TextToSpeech\.SUCCESS\)[\s\S]*?tts = null;[\s\S]*?failed\.shutdown\(\)/.test(phone),
  "failed TTS initialization releases the failed engine so a later request can retry");
check(/raw == null \|\| raw\.length\(\) > MAX_PDF_JSON/.test(phone),
  "PDF export input is bounded before JSON parsing");
check(/synchronized \(this\)[\s\S]*?if \(pendingPdf != null\) return "fail";[\s\S]*?pendingPdf = raw;/.test(phone),
  "only one pending PDF picker request is accepted");
check(/notifyPdfSaved\("cancel"\)/.test(phone) && /notifyPdfSaved\(state\)/.test(phone),
  "PDF cancellation and background save result are returned to the page");
check(/window\.onPdfSaved && window\.onPdfSaved\(/.test(phone),
  "PDF result callback is dispatched to the WebView");
check(/plain\.length > 0x10000 - 28/.test(platforms),
  "encrypted platform payload fits the exact 64 KiB load limit including nonce and GCM tag");
check(/new FileOutputStream\(tmp\)[\s\S]*?out\.getFD\(\)\.sync\(\)/.test(platforms),
  "platform key data is flushed to a temporary file before replacement");
check(/Files\.move\(tmp\.toPath\(\), f\.toPath\(\), StandardCopyOption\.ATOMIC_MOVE, StandardCopyOption\.REPLACE_EXISTING\)/.test(platforms),
  "platform key replacement uses an atomic move when supported");
check(/catch \(AtomicMoveNotSupportedException e\)[\s\S]*?Files\.move\(tmp\.toPath\(\), f\.toPath\(\), StandardCopyOption\.REPLACE_EXISTING\)/.test(platforms),
  "platform key replacement has a same-directory fallback when atomic move is unavailable");
check(!/new FileOutputStream\(f\)/.test(platforms),
  "the previous encrypted platform file is never truncated before the new file is ready");

const pdfStart = phone.indexOf("static byte[] pdf(String raw)");
const pdf = pdfStart >= 0 ? phone.slice(pdfStart) : "";
check(pdf.includes("paint.breakText") && pdf.includes("canvas.drawText") && pdf.includes("y > 748f"),
  "PDF text wraps and advances onto a new page instead of overlapping");
check(pdf.includes("new PdfDocument()") && pdf.includes('Typeface.create("sans-serif"'),
  "PDF export uses Android's Unicode-capable system font");
check(pdf.includes('o.optString("head"') && pdf.includes('o.optString("footer"'),
  "PDF export includes the notes heading and report disclaimer");
check(pdf.includes("paint.breakText") && pdf.includes("canvas.drawText") && pdf.includes("document.writeTo(out)"),
  "PDF text wraps to the page width and Android writes the PDF structure");

check(pdf.includes('o.optJSONArray("notes")') && /notes\.optString\(i\)/.test(pdf),
  "PDF export renders each note entry instead of serializing the JSON array");

check(/startOwnedJob\(String owner, String cmd\)/.test(phone) && /jobStatusOwned\(String owner, String id\)/.test(phone) && /cancelOwnedJob\(String owner, String id\)/.test(phone),
  "ParallelPhone exposes owner-scoped Termux start/status/cancel methods");
check(/startOwnedJob\(String owner, String cmd\)/.test(termuxBridge) && /jobStatusOwned\(String owner, String rawId\)/.test(termuxBridge) && /cancelOwnedJob\(String owner, String rawId\)/.test(termuxBridge),
  "TermuxBridge implements owner-scoped start/status/cancel calls");
check(/jobStatus\(\)[\s\S]*?JOB\.owns\("legacy", JOB\.gen\)/.test(termuxBridge) && /cancelJob\(\)[\s\S]*?JOB\.owns\("legacy", g\)/.test(termuxBridge),
  "legacy unscoped page calls cannot read or cancel an owner-scoped job");
console.log(checks + " Parallel Android bridge audit checks passed");
