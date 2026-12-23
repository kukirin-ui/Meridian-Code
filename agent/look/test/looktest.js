/* build.look with the real reader (native/scan) on a small project, by a stand-in for Termux.   node agent/look/test/looktest.js */
"use strict";
const path = require("path"), fs = require("fs"), vm = require("vm"), os = require("os"), cp = require("child_process");
const K = require("../../../tools/check/testkit.js"), SCAN = path.join(K.root, "native/target/release/meridian-scan");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
const home = fs.mkdtempSync(path.join(os.tmpdir(), "look-")), proj = path.join(home, "shop"); let scan = SCAN, jobs = 0, saved = null;
const put = (p, t) => { fs.mkdirSync(path.dirname(path.join(proj, p)), { recursive: true }); fs.writeFileSync(path.join(proj, p), t); };
put("app/prices.py", "def total_price(items):\n    return sum(i.price for i in items)\n"); put("app/cart.py", "from app import prices\n\ndef show(items):\n    return total_price(items)\n");
put("app/old.py", "from app.prices import total_price\nprint(total_price([]))\n"); put("tests/test_prices.py", "from app.prices import total_price\n\ndef test_none():\n    assert total_price([]) == 0\n");
const w = { AbortController, setTimeout, clearTimeout, console, Date, Promise, btoa: (s) => Buffer.from(s, "binary").toString("base64"), unescape, encodeURIComponent, localStorage: { getItem: () => saved } };
w.window = w; vm.runInNewContext(K.page + "\n" + fs.readFileSync(K.web("meridian-look.js"), "utf8"), w);
w.MeridianEngines.answer("run", "script", (i) => { jobs++; const r = cp.spawnSync("sh", ["-c", i.script], { encoding: "utf8", env: Object.assign({}, process.env, { HOME: home, MERIDIAN_SCAN: scan }) }); return { state: "ran", code: r.status, out: r.stdout.trim() + "\n\nexit " + r.status };   /* as run.script answers */ });
const look = (q) => w.MeridianEngines.ask("build", "look", Object.assign({ root: proj }, q));
(async () => {
  if (!fs.existsSync(SCAN)) { console.log("skipped: native/scan is not built (gradle rustHost)"); process.exit(0); }
  let r = await look({ op: "uses", name: "total_price" });
  ok(r.verdict === "found" && r.output.definitions[0].file === "app/prices.py" && r.output.uses.length >= 3, "who defines a name and who uses it", r);
  r = await look({ op: "map", focus: ["app/cart.py"], budget: 2000 }); ok(/app\/prices\.py/.test(r.output.map) && /total_price/.test(r.output.map), "the map", r);
  r = await look({ op: "impact", files: ["app/prices.py"] }); ok(JSON.stringify(r.output).includes("tests/test_prices.py"), "the tests a change touches", r);
  jobs = 0; r = await look({ op: "error", error: 'Traceback (most recent call last):\n  File "/data/data/com.termux/files/home/shop/app/cart.py", line 4, in show\nNameError: name \'total_price\' is not defined' });
  ok(r.verdict === "found" && /total_price is defined in app\/prices\.py:1/.test(r.output.text) && /does not see it there/.test(r.output.text) && jobs === 1, "an error, no model: the missing name is defined in another file; one job", [r, jobs]);
  ok(r.output.places[0].path === "app/cart.py" && r.output.places[0].line === 4 && r.output.files.includes("app/prices.py"), "the place in the project's own path, and the files to read", r.output);
  r = await look({ op: "error", error: "NameError: name 'show_all_of_it' is not defined" }); ok(/Nothing in the project defines show_all_of_it/.test(r.output.text), "a name nobody defines", r);
  r = await look({ op: "error", error: "NameError: name 'total_pirce' is not defined" }); ok(/the nearest name is total_price \(app\/prices\.py:1\)/.test(r.output.text), "a misspelled name: the nearest one there is", r);
  r = await look({ op: "around", places: [{ path: "app/prices.py", line: 2 }], budget: 4000 }); ok(r.verdict === "found" && r.output.items[0].role === "target" && r.output.items.some((x) => x.role === "caller" && x.file === "tests/test_prices.py"), "the function at a line, and who calls it", r);
  w.localStorage.setItem = () => {}; vm.runInNewContext(fs.readFileSync(K.web("meridian-render.js"), "utf8") + "\n" + fs.readFileSync(K.web("meridian-diagram.js"), "utf8"), w);
  r = await w.MeridianEngines.ask("media", "diagram", { project: proj }); ok(r.state === "done" && r.output.title === "Project" && /cart/.test(r.output.text) && /prices/.test(r.output.text) && /imports/.test(r.output.mermaid), "media.diagram draws the project's own links (a small one by its files)", r);
  r = await w.MeridianEngines.ask("media", "diagram", { project: proj, focus: "old.py" }); ok(r.state === "done" && r.output.boxes === 2, "or only what one file touches", r);
  { const D = w.MeridianDiagram, ir = D.fromEdges({ level: "file", total: 9, nodes: [{ id: "a.js" }, { id: "b.js" }, { id: "c.js" }], edges: [{ from: "a.js", to: "b.js", imports: 0, uses: 1, names: ["Look"] }] }); ok(D.check(ir).ok && ir.entities.length === 2 && ir.relations[0].dash === true && ir.relations[0].label === "Look" && ir.limits.length === 2, "a used name is a dashed line with its name, and what was left out is said", ir); }
  r = await look({ op: "error", error: "all is well" }); ok(r.verdict === "nothing", "no name, no place: nothing", r);
  r = await look({ op: "map", root: home }); ok(r.state === "failed" && /project folder itself/.test(r.why), "the whole home is refused", r);
  r = await look({ op: "map", root: "/etc" }); ok(r.state === "failed" && /inside your home/.test(r.why), "a folder outside is refused", r);
  fs.symlinkSync("/etc", path.join(home, "sly")); r = await look({ op: "map", root: path.join(home, "sly") }); ok(r.state === "failed" && /inside your home/.test(r.why), "also through a link", r);
  r = await look({ op: "map", root: "~/shop" }); const r2 = await look({ op: "map", root: "$HOME/shop" }); ok(r.verdict === "found" && r2.verdict === "found", "a folder as the Console writes it", [r, r2]);
  r = await look({ op: "map", root: proj + "'; touch " + home + "/bad; '" }); ok(r.state === "failed" && !fs.existsSync(home + "/bad"), "a folder's name runs nothing", r);
  saved = JSON.stringify({ root: proj }); r = await look({ op: "uses", root: "", name: "show" }); ok(r.verdict === "found", "no folder said: the one open in the Coder", r);
  saved = null; r = await look({ op: "error", root: "", error: "name 'x' is not defined" }); ok(r.verdict === "nothing", "and none open: nothing, no error", r);
  scan = ""; r = await look({ op: "map" }); ok(r.verdict === "not-here", "a Core without the reader says so", r);
  const L = w.MeridianLook; ok(L._names("cannot find symbol\n  symbol:   class CartView\n")[0] === "CartView" && L._names("error[E0425]: cannot find function `add_all` in this scope")[0] === "add_all" && L._names("e: Unresolved reference 'fooBar'.")[0] === "fooBar", "Java, Rust and Kotlin say it in their own words");
  fs.rmSync(home, { recursive: true, force: true }); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
