"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..", "..", "..");
const runner = fs.readFileSync(path.join(ROOT, "core/work/src/android/java/com/meridian/core/work/TermuxRunner.java"), "utf8");
const stream = fs.readFileSync(path.join(ROOT, "core/work/src/main/java/meridian/core/work/TermuxStream.java"), "utf8");
let fails = 0;
const ok = (condition, name) => { console.log((condition ? "ok   " : "FAIL ") + name); if (!condition) fails++; };

const start = runner.indexOf("for (int i = 0; i < 3 && rd == null; i++)");
const end = runner.indexOf("if (rd == null) throw", start);
const handshake = start >= 0 && end > start ? runner.slice(start, end) : "";
const deadline = handshake.indexOf("so.setSoTimeout(acceptMs)");
const auth = handshake.indexOf("TermuxStream.accept");
const unlimited = handshake.indexOf("so.setSoTimeout(0)");
ok(deadline >= 0 && auth > deadline && unlimited > auth && handshake.includes("SocketTimeoutException"),
  "unauthenticated loopback peers have a bounded token handshake; only the verified job gets an unlimited stream");

const acceptStart = stream.indexOf("public static BufferedReader accept(InputStream in, String token)");
const acceptEnd = stream.indexOf("private static final Pattern EXIT", acceptStart);
const accept = acceptStart >= 0 && acceptEnd > acceptStart ? stream.slice(acceptStart, acceptEnd) : "";
ok(accept.includes("pos >= token.length()") && accept.includes("consumed > token.length() + 2") && !accept.includes("readLine()"),
  "Termux authentication rejects a mismatched or oversized token line without readLine's unbounded allocation");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
