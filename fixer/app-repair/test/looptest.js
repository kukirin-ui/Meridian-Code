/* tools/repair/loop.py on a small source of its own, with git, node and a stand-in for the builder: each step counts only when it is
   true, and nothing can be skipped. node tools/check/test_stations.js fixer/app-repair */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process"); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const H = fs.mkdtempSync(path.join(os.tmpdir(), "loop-")), R = path.join(H, "Meridian-Code"), DL = path.join(H, "Download");
const w = (f, t) => { f = path.join(R, f); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const env = Object.assign({}, process.env, { HOME: H, MERIDIAN_DOWNLOAD: DL, MERIDIAN_REPAIR_DIR: path.join(H, "r"), MERIDIAN_REPAIR_TEST: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", PYTHONDONTWRITEBYTECODE: "1" });
const git = (...a) => cp.execFileSync("git", a, { cwd: R, env, stdio: ["ignore", "pipe", "pipe"] }).toString();
const loop = (args, input) => { const r = cp.spawnSync("python3", ["tools/repair/loop.py", ...args], { cwd: R, env, input: input || "", timeout: 25000 }); return { ok: r.status === 0, t: String(r.stdout) + String(r.stderr) }; };
fs.mkdirSync(DL, { recursive: true }); fs.mkdirSync(R, { recursive: true });
w("tools/repair/loop.py", fs.readFileSync(path.join(__dirname, "..", "..", "..", "tools", "repair", "loop.py")));
w("tools/build/phone-build.sh", 'mkdir -p "$3"; echo "built $2" > "$3/meridian-$2-1.0-unsigned.apk"\n'); w("tools/sign-app.sh", 'cp "$2" "$MF_DEST/meridian-$1-1.0.apk"\n');
w("front/glegoo/conf/version.properties", "versionCode=1\nversionName=1.0\n"); w("front/glegoo/station.json", "{}"); w("front/glegoo/web/assets.json", '{"www":{"a.js":"front/glegoo/web/a.js"}}');
w("front/glegoo/web/a.js", "module.exports = function (o) {\n  return o.name.length;\n};\n"); w("front/glegoo/test/oldtest.js", 'require("assert").strictEqual(require("../web/a.js")({ name: "ab" }), 2);\n');
git("init", "-q"); git("add", "-A"); git("commit", "-q", "-m", "one");
const T = "front/glegoo/test/nonametest.js", PROOF = 'require("assert").strictEqual(require("../web/a.js")({}), 0);\n';
const diff = (to) => "--- a/front/glegoo/web/a.js\n+++ b/front/glegoo/web/a.js\n@@ -1,3 +1,3 @@\n module.exports = function (o) {\n-  return o.name.length;\n+  return " + to + ";\n };\n";

ok(!loop(["start", "glegoo"]).ok, "without a crash file nothing begins"); ok(!loop(["start", "bank"]).ok, "only Meridian's own apps");
fs.writeFileSync(path.join(DL, "meridian-glegoo-crash-1798893000000.txt"), "Version: 1.0 (1)\nThe page fell over: TypeError\n    at f (file:///android_asset/www/a.js:2:17)\n");
let r = loop(["start", "glegoo"]); ok(r.ok && /front\/glegoo\/web\/a\.js, line 2/.test(r.t) && /return o\.name\.length/.test(r.t), "a fall of a page leads to the line of its source", r.t);
for (const s of [["patch"], ["build"], ["sign"], ["close", "x"], ["keep"]]) ok(!loop(s, diff("0")).ok, s[0] + " cannot be skipped to");
ok(!loop(["read", "../../etc/passwd", "1", "3"]).ok && !loop(["read", "/etc/passwd", "1", "3"]).ok, "only the source is read");
ok(!loop(["prove", T], 'require("assert").ok(true);\n').ok, "a test that passes proves nothing"); ok(!loop(["prove", "front/glegoo/test/oldtest.js"], PROOF).ok, "no old test is written over"); ok(!loop(["prove", "tools/repair/test/xtest.js"], PROOF).ok, "a proof lies in a station"); ok(!loop(["prove", T], "const (").ok, "a test that does not run proves nothing");
r = loop(["prove", T], PROOF); ok(r.ok && /fails on the source as it is/.test(r.t), "the proof fails before the repair", r.t);
r = loop(["patch"], diff('"x"')); ok(!r.ok && /still there/.test(r.t), "a repair that does not help is none", r.t); r = loop(["patch"], diff("0")); ok(!r.ok && /breaks something else/.test(r.t), "a repair that breaks another test is none", r.t);
for (const f of ["tools/sign-app.sh", "front/glegoo/test/oldtest.js"]) { const old = fs.readFileSync(path.join(R, f), "utf8").trimEnd(); r = loop(["patch"], "--- a/" + f + "\n+++ b/" + f + "\n@@ -1 +1 @@\n-" + old + "\n+x\n"); ok(!r.ok && /may not touch/.test(r.t), "a repair does not touch " + f, r.t); }
ok(!loop(["build"]).ok, "after a bad try nothing old is built");
r = loop(["patch"], diff("(o.name || \"\").length")); ok(r.ok && /passes, and so does everything beside it/.test(r.t), "the repair holds", r.t);
r = loop(["build"]); ok(r.ok, "the app is built", r.t); r = loop(["patch"], diff('"x"')); ok(!r.ok && !loop(["sign"]).ok, "a bad try after it takes the build back"); loop(["patch"], diff("(o.name || \"\").length")); loop(["build"]);
r = loop(["sign"]); ok(r.ok && fs.existsSync(path.join(DL, "meridian-glegoo-1.0.apk")), "signed", r.t);
const late = path.join(DL, "meridian-glegoo-crash-1798999999999.txt"); fs.writeFileSync(late, "x"); fs.utimesSync(late, Date.now() / 1000 + 5, Date.now() / 1000 + 5); ok(!loop(["close", "x"]).ok, "a new fall keeps it open"); fs.unlinkSync(late);
ok(git("status", "--porcelain") === "", "the real source was not touched"); ok(loop(["close", "the same taps"]).ok, "closed");
r = JSON.parse(loop(["show", "--json"]).t); ok(Object.keys(r.steps).length === 6 && r.steps.found.at <= r.steps.closed.at, "the record holds six steps with their times");
r = loop(["keep"]); ok(r.ok && /Nothing was pushed/.test(r.t) && git("status", "--porcelain") === "" && /a\.js/.test(git("show", "--stat", "HEAD")) && /nonametest/.test(git("show", "--stat", "HEAD")), "kept as one commit with its test", r.t);
ok(loop(["drop"]).ok && !fs.existsSync(path.join(H, "r", "tree")), "its copy is gone");
fs.rmSync(H, { recursive: true, force: true }); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
