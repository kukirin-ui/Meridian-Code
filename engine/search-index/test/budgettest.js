/* A search keeps to the time its caller has: python3 test/budget_check.py (a stand-in reranker on 127.0.0.1). */
"use strict";
const cp = require("child_process"), path = require("path");
const r = cp.spawnSync("python3", [path.join(__dirname, "budget_check.py")], { encoding: "utf8", timeout: 120000 });
process.stdout.write((r.stdout || "") + (r.stderr || ""));
process.exit(r.status === 0 ? 0 : 1);
