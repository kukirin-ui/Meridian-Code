/* Port 8087's model is pinned (conf/model.json): a name, an https address on Hugging Face, a SHA-256 and a size, and it is
   the file the preset names.   node ports/8087/test/modeltest.js */
"use strict";
const fs = require("fs"), path = require("path");
const D = path.join(__dirname, "..");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 300) : "")); if (!c) fails++; };
const m = JSON.parse(fs.readFileSync(path.join(D, "conf/model.json"), "utf8"));
const preset = fs.readFileSync(path.join(D, "conf/preset.env"), "utf8");
const model = (preset.match(/^MODEL='([^']*)'/m) || [])[1] || "";
ok(/^[0-9a-f]{64}$/.test(m.sha) && Number.isInteger(m.size) && m.size > 100e6, "pinned: a SHA-256 and a size in bytes", JSON.stringify(m));
ok(/^https:\/\/huggingface\.co\/litert-community\/[^/]+\/resolve\/[^/]+\//.test(m.url) && m.url.endsWith("/" + m.name), "from litert-community on Hugging Face, the file itself", m.url);
ok(m.name.endsWith(".litertlm") && path.basename(model) === m.name, "the file the preset names", model);
ok(/^BUILD='litert'$/m.test(preset) && /^ROLE='chat'$/m.test(preset), "a LiteRT-LM chat port");
ok(/^litert \d+\.\d+\.\d+$/.test(fs.readFileSync(path.join(D, "conf/build.env"), "utf8").trim()), "its build is a pinned LiteRT-LM version");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
