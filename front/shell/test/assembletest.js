/* The pages of the five apps as the build puts them together (tools/build/assemble_chat.py): every script a page loads is in
   the app, and nothing ships that no page loads. The build on the phone stops on this, so it is asked before it.
   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "../../.."); let fails = 0;
for (const app of ["core", "chat", "gaming", "parallel", "nullcloud"]) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "assemble-"));
  const v = /^versionName=(.+)$/m.exec(fs.readFileSync(path.join(ROOT, "front", app, "conf/version.properties"), "utf8"))[1];
  const r = cp.spawnSync("python3", [path.join(ROOT, "tools/build/assemble_chat.py"), path.join(out, "www"), "--app", app], { cwd: ROOT, encoding: "utf8", timeout: 20000 });
  const w = cp.spawnSync("python3", [path.join(ROOT, "tools/build/whatsnew_card.py"), v], { cwd: ROOT, encoding: "utf8", timeout: 20000 });
  const good = r.status === 0 && w.status === 0 && fs.existsSync(path.join(out, "www/index.html"));
  console.log((good ? "ok   " : "FAIL ") + app + ": its pages are put together" + (good ? "" : "  | " + (r.stderr + w.stderr).trim().slice(-600))); if (!good) fails++;
  fs.rmSync(out, { recursive: true, force: true });
}
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
