"use strict";

const assert = require("assert");
const cp = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const root = path.resolve(__dirname, "../../..");
const gate = fs.readFileSync(path.join(root, "front/parallel/src/android/java/com/meridian/shell/SingleFlightGate.java"), "utf8");
const net = fs.readFileSync(path.join(root, "front/parallel/src/android/java/com/meridian/shell/NetEvidence.java"), "utf8");
const javaTest = path.join(__dirname, "java/com/meridian/shell/SingleFlightGateTest.java");

assert.ok(/compareAndSet\(false, true\)/.test(gate), "gate acquisition must be atomic");
assert.ok(/if \(!DNS_GATE\.tryAcquire\(\)\)/.test(net), "a still-running DNS resolver must prevent another DNS worker");
assert.ok(/if \(!DNS_GATE\.tryAcquire\(\)\) \{[\s\S]*?finished = true;[\s\S]*?return null;/.test(net), "a busy resolver is reported without creating a replacement thread");
assert.ok(/finally \{[\s\S]*?releaseDnsGate\(\);/.test(net), "the DNS gate is released when the resolver actually finishes");
assert.ok(/catch \(RuntimeException \| Error e\)[\s\S]*?releaseDnsGate\(\);/.test(net), "thread-start failure must not leak the DNS gate");
assert.ok(/resolve\.start\("meridian-netevidence-dns", true\)/.test(net), "only DNS takes the single-flight gate");
assert.ok(/connect\.start\("meridian-netevidence-tcp", false\)/.test(net), "the bounded TCP probe remains independent");
assert.ok(/if \(a != null\) a\.join/.test(net), "a busy DNS gate is represented without joining a nonexistent thread");

const javacProbe = cp.spawnSync("javac", ["-version"], { encoding: "utf8" });
const javaProbe = cp.spawnSync("java", ["-version"], { encoding: "utf8" });
if (javacProbe.error || javacProbe.status !== 0 || javaProbe.error || javaProbe.status !== 0) {
  console.log("SKIP SingleFlightGateTest (JDK unavailable)");
  process.exit(0);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "parallel-dns-gate-"));
try {
  const out = path.join(dir, "classes");
  fs.mkdirSync(out);
  const source = path.join(root, "front/parallel/src/android/java/com/meridian/shell/SingleFlightGate.java");
  const compile = cp.spawnSync("javac", ["--release", "8", "-d", out, source, javaTest], { encoding: "utf8" });
  assert.strictEqual(compile.status, 0, "javac failed: " + compile.stderr);
  const run = cp.spawnSync("java", ["-cp", out, "com.meridian.shell.SingleFlightGateTest"], { encoding: "utf8", timeout: 15000 });
  assert.strictEqual(run.status, 0, "Java regression failed: " + run.stdout + run.stderr);
  assert.match(run.stdout, /PASS SingleFlightGateTest/);
  console.log("PASS Parallel NetEvidence single-flight source contract (8 checks)");
  process.stdout.write(run.stdout);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
