/* The archive Core hands Termux is enough to make the search index: python3 test/bundle_check.py */
"use strict";
const cp = require("child_process"), path = require("path");
const r = cp.spawnSync("python3", [path.join(__dirname, "bundle_check.py")], { encoding: "utf8", timeout: 120000 });
process.stdout.write((r.stdout || "") + (r.stderr || ""));
process.exit(r.status === 0 ? 0 : 1);
