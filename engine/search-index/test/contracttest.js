/* The search server's contract: python3 test/contract_check.py keeps 40 answers. */
"use strict";
const cp = require("child_process"), path = require("path");
const r = cp.spawnSync("python3", [path.join(__dirname, "contract_check.py")], { encoding: "utf8", timeout: 400000 });
process.stdout.write((r.stdout || "") + (r.stderr || ""));
process.exit(r.status === 0 ? 0 : 1);
