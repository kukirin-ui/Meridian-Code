/* coder.py's edit with the real editor (native/edit) and without it.   node agent/coder/test/edittest.js */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
const K = require("../../../tools/check/testkit.js"), EDIT = path.join(K.root, "native/target/release/meridian-edit");
globalThis.window = globalThis; require(K.web("meridian-tools.js")); require(K.web("meridian-coder.js"));
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 600) : "")); if (!c) fails++; };
if (!fs.existsSync(EDIT)) { console.log("skipped: native/edit is not built (gradle rustHost)"); process.exit(0); }
const home = fs.mkdtempSync(path.join(os.tmpdir(), "edit-")), proj = path.join(home, "p"), py = path.join(home, "coder.py"), A = path.join(proj, "a.py");
fs.mkdirSync(proj); fs.writeFileSync(py, globalThis.MeridianCoder.SCRIPT);
const FILE = "def start(port):\n    limit = 50\n    lock()\n\n    open_it(port, limit)\n    say('ready')\n    return limit\n";
let editor = EDIT;
const op = (name, a) => { let out; try { out = cp.execFileSync("python3", [py, name, Buffer.from(JSON.stringify(Object.assign({ root: proj }, a))).toString("base64")], { encoding: "utf8", env: Object.assign({}, process.env, { HOME: home, MERIDIAN_EDIT: editor }) }); } catch (e) { out = String(e.stdout || "") + String(e.stderr || ""); } const m = /\{[\s\S]*\}/.exec(out); return m ? JSON.parse(m[0]) : { raw: out }; };
const edit = (search, replace) => { fs.writeFileSync(A, FILE); return op("edit", { path: "a.py", search, replace, turn: 1, sid: "s" }); };
const now = () => fs.readFileSync(A, "utf8");
const S = "    limit = 57\n    lock()\n    open_it(port, limit)\n    say('ready')\n    return limit";
let r = edit(S, S.replace("ready", "open")); ok(r.ok && now() === FILE.replace("ready", "open"), "the model wrote 57 for 50 and lost a blank line: only its wish is in the file", [r, now()]);
r = op("undo", { turn: 1, sid: "s" }); ok(now() === FILE, "and Undo brings the file back", [r, now()]);
r = edit("    limit = 57\n    lock()", "    limit = 60\n    lock()"); ok(!r.ok && now() === FILE && /limit = 50/.test(JSON.stringify(r)), "it wants to change the very number it got wrong: refused, with the file's own lines", r);
r = edit("    say('ready')", "    say('ready'"); ok(!r.ok && now() === FILE && /syntax/.test(JSON.stringify(r)), "Python itself still judges the syntax", r);
r = edit("    nothing_like_this(at_all)\n    or_this_one()", "    x()"); ok(!r.ok && now() === FILE, "what is not there is not changed", r);
ok(!fs.existsSync(path.join(home, ".meridian/cache/agent-coder/edit")), "the editor's own undo copies do not pile up");
editor = ""; r = edit(S, S.replace("ready", "open")); ok(!r.ok && now() === FILE, "without the editor the old rule stands: refused", r);
r = edit("    say('ready')", "    say('open')"); ok(r.ok && now() === FILE.replace("ready", "open"), "and an exact edit goes in", r);
fs.rmSync(home, { recursive: true, force: true }); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
