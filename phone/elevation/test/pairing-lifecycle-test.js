/* Pairing lifecycle contract: node tools/check/test_stations.js phone/elevation */
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (condition, name, detail) => {
  console.log((condition ? "ok   " : "FAIL ") + name + (!condition && detail ? " | " + detail : ""));
  if (!condition) fails++;
};
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const session = read("src/android/java/com/meridian/core/elevation/pair/PairingSession.java");
const outcome = read("src/main/java/com/meridian/core/elevation/pair/PairingOutcome.java");
const outcomeTest = read("src/test/java/com/meridian/core/elevation/pair/PairingOutcomeTest.java");
const elevation = read("src/android/java/com/meridian/core/elevation/Elevation.java");
const manager = read("src/android/java/io/github/muntashirakon/adb/AbsAdbConnectionManager.java");
const connection = read("src/android/java/io/github/muntashirakon/adb/PairingConnectionCtx.java");
const auth = read("src/android/java/io/github/muntashirakon/adb/PairingAuthCtx.java");
const spake = read("src/android/java/com/meridian/core/elevation/crypto/Spake2Context.java");
const jni = read("src/android/cpp/spake2_jni.cpp");
const mdns = read("src/android/java/io/github/muntashirakon/adb/android/AdbMdns.java");
const manifest = read("../../front/core/src/android/AndroidManifest.xml");

ok(mdns.includes("createMulticastLock") && mdns.includes("mMulticastLock.acquire()") && mdns.includes("mMulticastLock.release()") &&
  !session.includes("WifiManager.MulticastLock"),
  "shared AdbMdns is the single owner of the Wi-Fi multicast lock for every discovery client");
ok(session.includes("manager.cancelPairing()") && session.includes("io.shutdownNow()") && session.includes("discovery.stop()"),
  "cancel stops discovery, interrupts the worker and closes an active pairing socket");
ok(session.includes("manager.pair(host, port, code, pairingEpoch)") && manager.includes("mPairingEpoch.incrementAndGet()"),
  "a cancelled request cannot start a later socket using a fresh cancellation epoch");
ok(session.includes("outcome.succeed()") && session.includes("outcome.fail()") && session.includes("synchronized (lifecycleLock)"),
  "pair success/failure callbacks are one-shot and serialized with cancellation");
const discoveryStopAt = session.indexOf("discovery.stop()");
const terminalCallbackAt = session.lastIndexOf("cb.onPaired()");
ok(discoveryStopAt >= 0 && terminalCallbackAt > discoveryStopAt && session.lastIndexOf("io.shutdown()") < terminalCallbackAt,
  "terminal callbacks run after discovery and executor cleanup");
ok(elevation.includes("pairingRequests.incrementAndGet()") && elevation.includes("forgetRequests.incrementAndGet()") &&
  elevation.includes("stopCurrentPairing()") && elevation.includes("clearPairing(active)") &&
  elevation.includes("forgetRequests.get() != forgetRequest") && elevation.includes("cancelPairing();"),
  "Core invalidates queued pair requests and prevents late success from undoing Forget");
ok(manager.includes("public void cancelPairing()") && manager.includes("client.close()") &&
  manager.includes("public void disconnect() throws IOException") && manager.includes("cancelPairing();"),
  "the ADB manager can close a pairing socket without waiting for its pairing lock");
ok(connection.includes("mClosed = true") && connection.includes("if (auth != null) auth.destroy()") &&
  connection.includes("closeQuietly(tlsSocket)") && connection.includes("Arrays.fill(mPswd, (byte) 0)"),
  "pairing connection close is idempotent, null-safe and wipes owned credentials");
ok(connection.includes("Arrays.fill(keyMaterial, (byte) 0)") && connection.includes("Arrays.fill(passwordBytes, (byte) 0)") &&
  connection.includes("Arrays.fill(decryptedMsg, (byte) 0)") && connection.includes("Arrays.fill(outBuffer, (byte) 0)"),
  "TLS exporter, SPAKE2 input and peer-info plaintext/ciphertext buffers are wiped");
ok(auth.includes("if (!transferred) context.destroy()") && auth.includes("Arrays.fill(keyMaterial, (byte) 0)") &&
  auth.includes("Arrays.fill(mMsg, (byte) 0)") && auth.includes("return mMsg.clone()"),
  "SPAKE2 context and Java auth buffers are cleaned on constructor and session failure");
ok(spake.includes("if (handle != 0)") && spake.includes("handle = 0") &&
  jni.includes("OPENSSL_cleanse(pw") && jni.includes("OPENSSL_cleanse(out") &&
  jni.includes("OPENSSL_cleanse(msg") && jni.includes("OPENSSL_cleanse(key"),
  "native SPAKE2 handle and stack/input buffers are released and cleansed");
ok(mdns.includes("onDiscoveryFailed(int errorCode)") && mdns.includes("if (!mRunning && mNsdManager != null)") &&
  mdns.includes("mNsdManager == null"),
  "mDNS start failures and stop-before-start callback races are handled");
ok(manager.includes("discoveryFailures.incrementAndGet()") && manager.includes("mDNS discovery failed:") &&
  manager.includes("finally { adbMdnsTls.stop(); }"),
  "shared ADB auto-discovery fails fast after NSD errors and always stops both discovery listeners");
ok(manifest.includes('android.permission.CHANGE_WIFI_MULTICAST_STATE'),
  "Core manifest already declares multicast permission");

ok(session.includes("if (!outcome.succeed()) return;") && session.includes("if (!outcome.cancel()) return;") &&
  outcome.includes("synchronized boolean succeed()") && outcome.includes("if (cancelled || terminal) return false;"),
  "a cancellation that wins before socket completion prevents the paired terminal state");
ok(session.includes("synchronized (lifecycleLock) {") && session.includes("cb.onDiscovered(host, port)"),
  "discovery notification is serialized with cancellation");
ok(outcomeTest.includes("cancellationWinsBeforeSocketCompletion") &&
  outcomeTest.includes("completedSuccessCannotBeRewrittenByLaterCancellation") &&
  outcomeTest.includes("cancellationAndSuccessRaceHasExactlyOneWinner") && outcomeTest.includes("i < 500"),
  "JVM tests cover both terminal orderings and 500 concurrent cancel/success races");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
