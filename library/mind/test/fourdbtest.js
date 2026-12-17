/* Core's four databases (2026-12-13): each owner on its own file, one writer and half the CPUs (3 to 6) as readers each (kernel/db Pool), no
   global lock left, writes grouped on the right database, the old file split once and kept, and a page never waits long
   for a search. The pool and the split themselves are JVM-tested (PoolTest, SplitTest); this checks the phone side.
   node tools/check/test_stations.js library/mind */
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process");
const ROOT = path.join(__dirname, "..", "..", "..");
const R = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const java = cp.execSync("git ls-files '*.java'", { cwd: ROOT }).toString().split("\n").filter((f) => f && !/\/found\//.test(f));
const src = java.map((f) => [f, fs.readFileSync(path.join(ROOT, f), "utf8")]);
ok(!src.some(([, s]) => /AndroidDb\.LOCK/.test(s)), "no global database lock is left anywhere", src.filter(([, s]) => /AndroidDb\.LOCK/.test(s)).map(([f]) => f).join(", "));
const opens = src.filter(([, s]) => /AndroidDb\.get\(/.test(s));
ok(opens.length >= 8 && opens.every(([, s]) => !/AndroidDb\.get\(\s*[a-zA-Z.()]+\s*\)/.test(s)), "every opener names its database", opens.map(([f]) => f).join(", "));
const owner = { "library/mind": "KNOWLEDGE", "library/episodes": "LEARNING", "library/learned": "LEARNING", "library/learn-export": "LEARNING", "library/fixes": "FIXES", "core/ledger": "LEDGER", "core/constitution": "LEDGER" };
for (const [st, db] of Object.entries(owner)) {
  const mine = opens.filter(([f]) => f.startsWith(st + "/"));
  ok(mine.length > 0 && mine.every(([, s]) => new RegExp("AndroidDb\\.get\\([a-zA-Z]+, Split\\." + db + "\\)").test(s)), st + " opens only its own database (" + db.toLowerCase() + ")");
}
const adb = R("library/mind/src/android/java/com/meridian/core/mind/AndroidDb.java");
ok(/PRAGMA journal_mode=WAL/.test(adb) && /PRAGMA busy_timeout=5000/.test(adb) && /PRAGMA query_only=1/.test(adb) && /READERS = Pool\.readerCount\(Runtime\.getRuntime\(\)\.availableProcessors\(\)\)/.test(adb), "each file: WAL, a busy timeout, readers sized from the CPUs that cannot write");
ok(/full \? "PRAGMA synchronous=FULL" : "PRAGMA synchronous=NORMAL"/.test(adb) && /Split\.LEDGER\.equals\(name\)\)\);/.test(adb), "synchronous NORMAL, the ledger FULL");
ok(/copyFile\(old, backup\)/.test(adb) && /targetsHealthy\(dir\)/.test(adb) && /writeMarker\(done, "split/.test(adb) && /!old\.exists\(\) && backup\.exists\(\)/.test(adb) && /return "legacy: "/.test(adb) && /drop\(target\)/.test(adb) && !/old\.renameTo\(/.test(adb), "the legacy source is never moved; backup and split marker are committed only after verified targets, and interrupted splits recover");
ok(/boolean sourceVerified = false/.test(adb) && /sourceVerified = true/.test(adb) && /if \(sourceVerified\) for \(String name : Split\.NAMES\) drop/.test(adb), "failed migration preserves existing split files until the legacy source passes integrity checks");
const api = R("library/mind/src/android/java/com/meridian/core/mind/MindApi.java");
ok(/if\s*\(writes == null\)\s*\{[\s\S]*?r = mm\.call\(ctx, input, caller\);[\s\S]*?\} else \{[\s\S]*?AndroidDb\.get\(ctx, writes\)\.write\(/.test(api) && /add\("mind\.put", Split\.KNOWLEDGE/.test(api) && /add\("mind\.query", \(c/.test(api), "a writing method holds its database's writer; a reading one holds nothing");
ok(/MindApi\.add\("mind\.episode", Split\.LEARNING/.test(R("library/episodes/src/android/java/com/meridian/core/episodes/EpisodesApi.java")) && /MindApi\.add\("mind\.proof", Split\.LEDGER/.test(R("core/constitution/src/android/java/com/meridian/core/constitution/ConstitutionApi.java")), "episodes write on learning, proofs on the ledger");
ok(/AndroidDb\.get\(c, Split\.LEDGER\)\.write\(\(\) -> \{ l\.append/.test(R("core/ledger/src/android/java/com/meridian/core/ledger/LedgerApi.java")), "a ledger record is appended with the ledger's writer held (the chain stays whole)");
const data = R("bus/link/src/android/java/com/meridian/port/Data.java");
ok(/"query"\.equals\(op\) \|\| "rank"\.equals\(op\)/.test(data) && /SEARCH_MS = 1500/.test(data) && /"busy\\":true/.test(data), "a page waits at most 1.5 s for a search or a draw; writes are never cut short");
const surv = R("care/survival/src/android/java/com/meridian/core/survival/Survival.java");
ok(/o\.put\("databases", databases\(\)\)/.test(surv) && /o\.put\("knowledgeWaits", waits\(\)\)/.test(surv) && /AndroidDb\.all\(c\)/.test(surv), "Survival shows the databases and their waits, and checks each file");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
