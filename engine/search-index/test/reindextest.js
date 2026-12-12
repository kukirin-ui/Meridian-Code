/* The search index follows the embedding model: python3 test/reindex_check.py (a stand-in embedding server on 127.0.0.1). */
"use strict";
const cp = require("child_process"), path = require("path");
const r = cp.spawnSync("python3", [path.join(__dirname, "reindex_check.py")], { encoding: "utf8", timeout: 120000 });
process.stdout.write((r.stdout || "") + (r.stderr || ""));
process.exit(r.status === 0 ? 0 : 1);
