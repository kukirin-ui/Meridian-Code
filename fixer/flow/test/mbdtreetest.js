/* The real dependency tree (meridian-mbd-tree.js), the engine with it (meridian-mbd.js), and the old engine as eyes
   (meridian-diag-bridge.js). No browser.
   Fixtures in tests/diag-tree:
     debian-real-curl-python.tree      REAL output of the tree script, captured with real dpkg and readelf on a Debian
                                       machine (not Termux; the line formats are the same dpkg/readelf formats)
     termux-structure.tree             FIXTURE: a healthy Termux structure from the Termux package recipes
     termux-rsync-xxhash-missing.tree  FIXTURE: Termux, libxxhash.so.0 deleted (rsync package intact)
   None of these was captured on the owner's phone. To capture a real one: run the script Parallel shows in its COLLECT
   bubble ("Read how <program> is built"), or node -e "process.stdout.write(require('./apps/parallel/web/meridian-mbd-tree.js')
   .script(['rsync','git','python3','node','curl','llama-cli']))" > tree.sh; bash tree.sh > termux-tree.tree; then score with
   node tests/mbdheldout.js --data tests/diag-heldout2 --split heldout --merged --tree termux-tree.tree
   Also run here when dpkg exists: the script itself on this machine (real commands, read-only).
   node tests/mbdtreetest.js */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require("fs"), path = require("path"), vm = require("vm"), { execFileSync } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), W = path.join(ROOT, "apps/parallel/web"), FX = path.join(__dirname, "diag-tree");
const T = require(__K.web("meridian-mbd-tree.js")), M = require(__K.web("meridian-mbd.js"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (x !== undefined && x !== "" ? "  | " + x : "")); if (!c) fails++; };
const fx = f => fs.readFileSync(path.join(FX, f), "utf8");
const top = s => { const d = s.diagnoses()[0]; return d ? d.abnormal.join("+") : ""; };

/* 1. the script: read-only, names validated, valid shell */
const sc = T.script(["rsync", "git-remote-https"], { libs: ["libxxhash.so.0", "/data/data/com.termux/files/usr/lib/libcurl.so"] });
const shellOnly = sc.split("\n").filter(l => !/^#/.test(l)).join("\n");
ok(/dpkg -S/.test(sc) && /readelf -d/.test(sc) && /objdump -p/.test(sc) && /dpkg -s/.test(sc) && /dpkg -V/.test(sc) && /command -v/.test(sc), "the script uses command -v, dpkg -S, readelf (objdump fallback), dpkg -s and dpkg -V");
ok(!/\b(rm|mv|chmod|chown|pkg|apt|apt-get|pip|npm|sed -i|tee|dd|curl|wget)\b/.test(shellOnly.replace(/2>\/dev\/null|>\/dev\/null 2>&1/g, "")) && !/>\s*[^&\s|]/.test(shellOnly.replace(/2>\/dev\/null|>\/dev\/null|2>&1/g, "")),
  "the script changes nothing (no rm/mv/chmod/pkg/apt/pip/npm/sed -i/tee, no redirect into a file)");
ok(T.script(["a;rm -rf ~", "$(reboot)", "ok-name"]).indexOf("rm -rf") < 0 && T.script(["a;rm -rf ~"]) === "" && T.script([], { libs: ["../../etc/x.so", "libok.so.1;reboot"] }) === "", "names that are not plain program or library names never reach the shell");
let syntaxOk = true; try { execFileSync("bash", ["-n"], { input: sc }); } catch (e) { syntaxOk = false; }
ok(syntaxOk, "the script is valid bash");

/* 2. parsing the REAL dpkg/readelf output (Debian machine) */
const deb = T.parse(fx("debian-real-curl-python.tree"));
ok(deb.read && deb.ended && deb.linker === "readelf", "the real capture parses to the end; readelf was used");
ok(deb.cmds.curl && deb.cmds.curl.pkg === "curl" && deb.cmds.curl.libs.indexOf("libcurl.so.4") >= 0 && deb.libs["libcurl.so.4"].pkg === "libcurl4t64", "curl: owner from dpkg -S (\"pkg:arch\" handled), libcurl.so.4 owned by libcurl4t64", JSON.stringify(deb.cmds.curl).slice(0, 120));
ok(deb.libs["libnghttp2.so.14"] && deb.libs["libnghttp2.so.14"].via === "libcurl.so.4", "a library of a library is read too (libnghttp2 via libcurl)");
ok(deb.pkgs.curl.depends.join(",") === "libc6,libcurl4t64,zlib1g", "Depends: versions and :arch dropped", deb.pkgs.curl.depends.join(","));
ok(deb.verify.curl && deb.verify.curl.intact === true, "dpkg -V listing only missing docs and man pages is not a broken package");
ok(deb.pkgs.libgnutls30 && deb.pkgs.libgnutls30.installed === false && T.dependsOf(deb, "librtmp1").indexOf("libgnutls30") < 0 && /virtual names/.test(deb.notes.join(" ")),
  "a dependency name dpkg -s does not know (a virtual name another package provides) is dropped, said in notes, not reported broken");
ok(T.observations(deb).every(o => o.ok), "nothing in the real capture is reported broken", T.observations(deb).filter(o => !o.ok).map(o => o.component).join(","));
ok(T.util.verifyBreaks("??5??????   /data/data/com.termux/files/usr/lib/libz.so.1") === "/data/data/com.termux/files/usr/lib/libz.so.1" && T.util.verifyBreaks("??5?????? c /data/data/com.termux/files/usr/etc/x.conf") === null, "dpkg -V: a changed library counts, a changed config file does not");

/* 3. the script on THIS machine (real commands), when dpkg is here */
let haveDpkg = false; try { execFileSync("sh", ["-c", "command -v dpkg && command -v ls"], { stdio: "ignore" }); haveDpkg = true; } catch (e) { haveDpkg = false; }
if (haveDpkg) {
  const live = T.parse(execFileSync("bash", ["-c", T.script(["ls", "no-such-program-xyz"])], { encoding: "utf8", timeout: 60000 }));
  ok(live.ended && live.cmds.ls && live.cmds.ls.pkg && live.cmds["no-such-program-xyz"].missing, "run here with real dpkg: ls has an owner package, an unknown program is reported not on PATH", live.cmds.ls && live.cmds.ls.pkg);
} else console.log("skip the script on this machine: no dpkg here");

/* 4. Termux fixtures: a deleted library */
const rs = T.parse(fx("termux-rsync-xxhash-missing.tree"));
const robs = T.observations(rs), bad = robs.filter(o => !o.ok);
ok(rs.libs["libxxhash.so.0"].missing && rs.libs["libxxhash.so.0"].pkg === "xxhash", "a linked library that is not on disk: owner from dpkg -S */soname");
ok(bad.some(o => o.component === "pkg.xxhash" && o.source === "tree:ldpath") && bad.some(o => o.component === "pkg.xxhash" && o.source === "tree:dpkg-verify") && !bad.some(o => o.component === "pkg.rsync"),
  "tree evidence: pkg.xxhash broken (library missing, dpkg -V), pkg.rsync not blamed", bad.map(o => o.source + ":" + o.component).join(","));
ok(robs.some(o => o.component === "pkg.rsync" && o.ok), "rsync verified intact by dpkg -V");

/* 5. the engine with the tree */
const caseObs = { source: "linker", component: "proc.rsync", kind: "process", ok: false, severity: "fatal", code: "exit:1", message: "CANNOT LINK EXECUTABLE \"rsync\": library \"libxxhash.so.0\" not found" };
const s0 = M.session(); s0.observe(caseObs);
ok(s0.conflicts()[0].indexOf("pkg.xxhash") < 0 && /built-in maps were used \(fallback\)/.test(s0.explain()), "without the tree, rsync ends at its own package and explain() says the maps were the fallback");
const sT = M.session({ tree: T.parse(fx("termux-structure.tree")) }); sT.observe(caseObs);
ok(sT.conflicts()[0].indexOf("pkg.xxhash") >= 0 && sT.conflicts()[0].indexOf("pkg.zstd") >= 0 && /Dependency tree: read on this phone/.test(sT.explain()), "with the tree, every library package rsync loads is a suspect; explain() says the tree was read", sT.conflicts()[0].join(","));
const sR = M.session({ tree: rs }); sR.observe(caseObs); sR.observe(robs);
const rp = sR.repair();
ok(top(sR) === "pkg.xxhash" && rp && rp.component === "pkg.xxhash" && rp.confirmedBy.some(c => /tree:/.test(c)), "with the tree's own evidence: pkg.xxhash, and a repair confirmed by the read-only tree results", top(sR) + " " + JSON.stringify(rp && rp.confirmedBy));
const ap = M.applyTree(M.DEFAULT_SD, rs);
ok(ap.maps.cmdpkg.rsync === "rsync" && ap.maps.libpkg.libxxhash === "xxhash" && ap.maps.pkgdeps.rsync.indexOf("xxhash") >= 0 && M.DEFAULT_SD.maps.cmdpkg.rsync === undefined, "applyTree adds the real tree to a copy of the model (the defaults stay)");

/* 6. the old engine as eyes */
const ctxW = { console }; const vctx = vm.createContext({ window: ctxW, console, globalThis: ctxW });
vm.runInContext(__K.page, vctx); vctx.MeridianPage = ctxW.MeridianPage;
["meridian-diag.js", "meridian-diag-methods.js", "meridian-diag-bridge.js"].forEach(f => vm.runInContext(fs.readFileSync(__K.web(f), "utf8"), vctx, { filename: f }));
const D = ctxW.MeridianDiag, B = ctxW.MeridianDiagBridge;
const snap = D.snapshot({ cmd: "rsync -a src/ dst/", out: "CANNOT LINK EXECUTABLE \"rsync\": library \"libxxhash.so.0\" not found: needed by main executable\nexit 1", cwd: "", exitKnown: true });
const libT = so => M.libPackage(so, M.applyTree(M.DEFAULT_SD, rs)), libMap = so => M.libPackage(so);
const eyesT = JSON.parse(JSON.stringify(B.observations(snap, null, { lib: libT }))), eyesM = JSON.parse(JSON.stringify(B.observations(snap, null, { lib: libMap })));
ok(eyesT.some(o => o.component === "pkg.xxhash" && o.source === "old:missing" && o.kind !== "probe"), "the old reading names the library's owner when the tree knows it", eyesT.map(o => o.source + ":" + o.component).join(","));
ok(!eyesM.some(o => /xxhash/.test(o.component)), "without the tree the owner of an unknown library is never guessed from its name", eyesM.map(o => o.component).join(","));
ok(B.libsNamed(snap).join(",") === "libxxhash.so.0", "the libraries the error names are handed to the tree reader");
const sw = M.session(); sw.observe(eyesT.concat([{ source: "old:missing", component: "pkg.zlib", kind: "probe", ok: false }]));
ok(!sw.repair() && !/check|probe failed/.test(JSON.stringify(sw.diagnoses())) && /weak evidence/.test(sw.explain()), "weak observations alone never give a repair, even one that claims kind probe");
const sw2 = M.session(); sw2.observe(eyesT); sw2.recordProbe("check.pkg.xxhash", false);
ok(sw2.repair() && sw2.repair().component === "pkg.xxhash" && sw2.repair().confirmedBy.join(",") === "check check.pkg.xxhash failed", "a repair needs a real check; the text only pointed at it");
const sw3 = M.session(); sw3.observe(caseObs); const before = top(sw3); sw3.observe({ source: "old:network", component: "net.dns", kind: "log", ok: false, severity: "error" });
ok(top(sw3) === before, "a weak report the hard evidence does not support does not take over the top diagnosis", before + " -> " + top(sw3));
const rec = JSON.parse(JSON.stringify(B.recipes(snap, null, { lib: libT })));
ok(rec.some(r => r.component === "pkg.xxhash" && /libxxhash/.test(r.text) && r.fixes.length === 0), "the old explanation for the missing library is mapped to pkg.xxhash; its only rung was a read-only search, so no REPAIR step comes from it", rec.map(r => r.cause + "->" + r.component + ":" + r.fixes.length).join(","));
const hsnap = D.snapshot({ cmd: "clang tls.c -o tls", out: "tls.c:1:10: fatal error: 'openssl/ssl.h' file not found\n#include <openssl/ssl.h>\nexit 1", cwd: "", exitKnown: true });
const hrec = JSON.parse(JSON.stringify(B.recipes(hsnap, null, {})));
const hr = hrec.filter(r => r.component === "code.c.import")[0];
ok(hr && hr.fixes.length && hr.fixes.every(f => f.level !== "inspect") && hr.fixes.some(f => /pkg install -y openssl/.test(f.cmd)) && /openssl\/ssl\.h/.test(hr.text), "a recipe with a real step: the missing header's package (pkg install -y openssl), with the old explanation, mapped to code.c.import", JSON.stringify(hr && hr.fixes.map(f => f.title)));
ok(JSON.parse(JSON.stringify(B.observations(hsnap, null, {}))).some(o => o.component === "code.c.import" && o.source === "old:missing") , "the old reading of a missing header is a weak code.c.import observation");

console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
