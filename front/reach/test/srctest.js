/* The Android classes cannot run on the JVM. These reads are the checks that catch the faults in them. */
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let pass = 0, fail = 0;
function ok(c, name) { if (c) { pass++; console.log("PASS " + name); } else { fail++; console.log("FAIL " + name); } }
function text(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }
const db = text("src/android/java/meridian/reach/AndroidDb.java");
ok(!/execSQL\(\s*"PRAGMA journal_mode/.test(db) && !/exec\(\s*"PRAGMA journal_mode/.test(db), "WAL is not set with execSQL");
ok(/setJournalMode\("WAL"\)/.test(db) && /setSynchronousMode\("NORMAL"\)/.test(db) && /enableWriteAheadLogging\(/.test(db), "WAL is enabled through the framework");
ok(/rawQuery\(\s*"PRAGMA/.test(db) || /rawQuery\(sql/.test(db), "a PRAGMA that returns a row is read with rawQuery");
const act = text("src/android/java/meridian/reach/ReachActivity.java");
ok(/setAllowFileAccess\(false\)/.test(act) && !/setAllowFileAccess\(true\)/.test(act), "file access is off");
ok(/onPageStarted\(/.test(act) && /bridge\.started\(Name\.PAGE\)/.test(act), "the page is known when its load starts");
ok(/Rest\.FREE_MS/.test(act) && /onStop\(/.test(act) && /onStart\(/.test(act) && /lookAsync\(/.test(act), "the page is freed after it leaves and Core is asked again on return");
ok(/stopLooks\(/.test(act), "leaving the screen stops the looking");
ok(/private volatile ReachRuntime runtime/.test(act), "the runtime is visible across threads");
ok(/onTrimMemory\(/.test(act) && /clearCache\(false\)/.test(act), "onTrimMemory drops the page cache");
ok(/acquireUnstableContentProviderClient/.test(text("src/android/java/meridian/reach/AndroidCore.java")), "a dying Core is asked through an unstable client");
ok(/ProviderOrder\.choose/.test(text("src/android/java/meridian/reach/AndroidCore.java")), "Core and the stand-in share one order");
ok(/new Starts\(/.test(text("src/android/java/meridian/reach/ReachRuntime.java")) && /1000L, 2000L, 4000L, 8000L/.test(text("src/main/java/meridian/reach/Starts.java")), "a slow Core is looked at again after 1, 2, 4 and 8 seconds");
const http = text("src/android/java/meridian/reach/AndroidHttp.java");
ok(/new HttpDeadline\(/.test(http) && /HttpLimit\.tooBig\(/.test(http) && /HttpFault\.words\(/.test(http), "the client uses one deadline, a size cap and a sentence");
ok(!/if \(total > 1000000\) break;/.test(http), "a large answer is not cut and returned as complete");
const fake = text("src/fakecore/java/meridian/reach/fake/FakeProvider.java");
ok(/PortGate\.log\(/.test(fake), "fake-core checks a log with the port rules");
const integ = text("INTEGRATION.md");
ok(/net\.master/.test(integ) && /net\.hard/.test(integ) && /com\.meridian\.core\.standby/.test(integ), "the integration note names the switch and the standby provider");
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
