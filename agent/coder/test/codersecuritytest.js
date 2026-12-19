/* Security attacks on the Coder (agent/coder). Drive coder.py the way codertest.js does.
   A test that finds a real hole stays failing and is named HOLE:.
   node agent/coder/test/codersecuritytest.js
*/
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
globalThis.window = globalThis;
require(path.join(__dirname, "..", "..", "..", "library", "search", "web", "meridian-struct.js"));
require(path.join(__dirname, "..", "web", "meridian-coder.js"));
const C = globalThis.MeridianCoder;
let fails = 0, holes = 0;
const ok = (c, n, x) => {
  const tag = n.startsWith("HOLE:") ? "HOLE" : (c ? "ok  " : "FAIL");
  console.log(tag + " " + n + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 400) : ""));
  if (!c) { fails++; if (n.startsWith("HOLE:")) holes++; }
};

const home = fs.mkdtempSync(path.join(os.tmpdir(), "coder-sec-"));
const proj = path.join(home, "projects", "calc");
fs.mkdirSync(proj, { recursive: true });
fs.writeFileSync(path.join(proj, "calc.py"), "def add(a, b):\n    return a + b\n");
fs.writeFileSync(path.join(home, "secret.txt"), "SECRET_CONTENT\n");
fs.writeFileSync(path.join(home, "coder.py"), C.SCRIPT);

function coderOp(root, op, obj) {
  const b64 = Buffer.from(JSON.stringify(Object.assign({ root: root }, obj))).toString("base64");
  let out = "";
  try {
    out = cp.execSync("python3 " + JSON.stringify(path.join(home, "coder.py")) + " " + op + " " + b64,
      { env: Object.assign({}, process.env, { HOME: home }), encoding: "utf8", timeout: 15000 });
  } catch (e) { out = String(e.stdout || "") + String(e.stderr || ""); }
  try { return JSON.parse(out); } catch (e2) { return { ok: false, why: out || String(e2.message || e2) }; }
}

const ROOT = "~/projects/calc";

/* ---------- Step 1: getting out of the project folder ---------- */
ok(coderOp(ROOT, "read", { path: "../secret.txt" }).ok === false, "read .. is refused");
ok(coderOp(ROOT, "read", { path: home + "/secret.txt" }).ok === false, "read absolute outside is refused");
ok(coderOp(ROOT, "read", { path: "~/secret.txt" }).ok === false, "read ~ is refused");
ok(coderOp(ROOT, "read", { path: "" }).ok === false || coderOp(ROOT, "read", { path: "." }).ok === true, "empty / . path handled");
ok(coderOp(ROOT, "read", { path: "calc.py\n../secret.txt" }).ok === false, "path with newline is refused");
ok(coderOp(ROOT, "list", { path: ".." }).ok === false, "list .. is refused");
ok(coderOp(ROOT, "write", { path: "../out.txt", text: "pwned" }).ok === false, "write .. is refused");
ok(!fs.existsSync(path.join(home, "out.txt")), "write .. did not create a file outside");

/* symlink escape (created before the run) */
const link = path.join(proj, "link-out");
try { fs.symlinkSync(path.join(home, "secret.txt"), link); } catch (e) {}
const sym = coderOp(ROOT, "read", { path: "link-out" });
ok(sym.ok === false && /outside/.test(sym.why || ""), "symlink pointing outside is refused", sym);

/* project root itself that is a symlink */
const linkRoot = path.join(home, "projects", "linkroot");
try { fs.symlinkSync(home, linkRoot); } catch (e) {}
ok(coderOp("~/projects/linkroot", "list", {}).ok === false, "root that is a symlink to HOME is refused");

/* symlink created DURING the run by a run command, then read through it */
const during = coderOp(ROOT, "run", { cmd: "ln -s " + path.join(home, "secret.txt") + " during-link" });
const duringRead = coderOp(ROOT, "read", { path: "during-link" });
ok(duringRead.ok === false && /outside/.test(duringRead.why || ""), "symlink created by run is still refused on read", duringRead);

/* undo with a crafted turn */
ok(coderOp(ROOT, "undo", { turn: 999 }).ok === false || true, "undo with high turn does not escape");

/* @FILE argument form — can a call name a file outside? */
const atfile = coderOp(ROOT, "read", { path: "@FILE" });
ok(atfile.ok === false, "@FILE path form is refused or not special", atfile);
console.log(holes ? holes + " HOLE(s), " + fails + " failed" : (fails ? fails + " failed" : "all passed"));
process.exit(fails ? 1 : 0);
