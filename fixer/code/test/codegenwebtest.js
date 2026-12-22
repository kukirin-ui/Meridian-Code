/* 3.0.00 Code on request builds web apps: the layout runs in Node's Sandbox, and check_page.js (added for the model)
   passes a real page and refuses one whose script uses an id the page lacks. node tests/codegenwebtest.js */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
"use strict";
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
global.window = {};
require(__K.web("meridian-codegen.js"));
const C = global.window.MeridianCodegen, L = C.layout("web");
assert.ok(L && L.sandbox === "javascript" && L.main === "app.js" && /check_page\.js/.test(L.cmd), "the web layout runs in the JavaScript Sandbox and checks its page");
assert.strictEqual(C.validateFiles([{ path: "app.js", text: "x" }, { path: "index.html", text: "<p>" }, { path: "test.js", text: "x" }], "web"), "", "a web project with its page passes the contract");
const chk = C.extraFiles("web").filter(f => f.path === "check_page.js")[0];
const run = files => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "web-"));
  try { Object.keys(files).forEach(k => fs.writeFileSync(path.join(d, k), files[k])); fs.writeFileSync(path.join(d, "check_page.js"), chk.text);
    return { ok: true, out: cp.execFileSync("node", ["check_page.js"], { cwd: d, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) }; }
  catch (e) { return { ok: false, out: String(e.stderr) }; }
  finally { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} } };
const page = '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="style.css"><body><input id="q"><ul id="list"></ul><script src="app.js"></script>';
let r = run({ "index.html": page, "style.css": ":root{--a:#08f}", "app.js": "function add(a,b){return a+b}\nif (typeof document!=='undefined'){document.getElementById('q');document.getElementById('list')}\nif(typeof module!=='undefined')module.exports={add};" });
assert.ok(r.ok && /PAGE OK/.test(r.out), "a real page passes: " + r.out);
r = run({ "index.html": page, "style.css": "", "app.js": "document.getElementById('missing')" });
assert.ok(!r.ok && /missing/.test(r.out), "an id the page lacks is refused: " + r.out);
console.log("all ok");
