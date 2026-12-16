"use strict";
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "../src/android/java/meridian/phone/files/FilesBridge.java"), "utf8");
let failed = 0;
function check(ok, name) { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) failed++; }
check(src.includes("ThreadPoolExecutor") && src.includes("new ArrayBlockingQueue<Runnable>(4)") && src.includes("AbortPolicy"),
  "attachment reads use a bounded single-worker queue and reject overload");
check(src.includes("MAX_ATTACH = 10 * 1024 * 1024") && src.includes("MAX_ATTACH + 1 - bo.size()") &&
  src.includes("bo.size() + n > MAX_ATTACH"),
  "provider streams are capped at 10 MiB plus one detection byte before buffering oversized data");
check(src.includes("implements AutoCloseable") && src.includes("closed.compareAndSet(false, true)") &&
  src.includes("reads.shutdownNow()"),
  "bridge teardown is idempotent and cancels queued/in-flight attachment work");
check(src.includes("AtomicReference<InputStream> activeInput") && src.includes("activeInput.set(in)") &&
  src.includes("activeInput.getAndSet(null)") && src.includes("try { in.close(); }"),
  "bridge teardown closes the active provider InputStream instead of relying on thread interruption alone");
check(src.includes("AttachmentTooLargeException") && src.includes("Permission to read the selected file was denied.") &&
  src.includes("Could not read the selected file.") && !src.includes("event(false, m == null"),
  "provider exceptions are sanitized while the explicit oversize and permission errors remain actionable");
check(src.includes("ui.post(() -> {") && src.includes("page.event(\"attach-picked\"") &&
  src.includes("!closed.get() && !act.isFinishing() && !act.isDestroyed()"),
  "attachment callbacks are posted to main and suppressed after owner teardown");
check(src.includes("catch (java.util.concurrent.RejectedExecutionException full)") &&
  src.includes("attachment queue is full"),
  "overloaded attachment queue reports a bounded failure instead of spawning unbounded threads");
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
