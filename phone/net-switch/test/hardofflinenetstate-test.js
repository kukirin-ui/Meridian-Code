/* The shared page gate must report the VPN's observed hard-offline state, not just the app/master switches. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");
const src = fs.readFileSync(path.resolve(__dirname, "../web/meridian-net.js"), "utf8");
const native = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/port/Net.java"), "utf8");
let hard = true, nativeHard = null;
const context = {
  MeridianPage: { provide: function () {} },
  MeridianNet: { state: function () { return JSON.stringify(nativeHard === null ? { app: true, master: true } : { app: true, master: true, hard: nativeHard }); } },
  MeridianData: { get: function () { return JSON.stringify({ data: { net: { hard: hard } } }); } },
  location: { href: "https://appassets.androidplatform.net/index.html" },
  URL, Date, JSON, Promise, TypeError, setTimeout, Event
};
context.window = context;
vm.runInNewContext(src, context);
let state = context.MeridianNetState();
assert.strictEqual(state.hard, true);
assert.strictEqual(state.online, false, "hard offline must dominate app/master switches");
assert.match(context.MeridianOffline("https://example.com"), /hard offline is active/);
assert.strictEqual(context.MeridianOffline("http://127.0.0.1:8080"), "", "local model loopback remains allowed");
for (const url of [
  "http://10.1.0.4", "http://172.20.0.4", "http://192.168.1.4", "http://169.254.2.4",
  "http://255.255.255.255", "http://printer.local", "http://[fc00::1]", "http://[fe80::1]", "http://[ff02::1]"
]) assert.strictEqual(context.MeridianOffline(url), "", "local destination remains allowed: " + url);
hard = false;
state = context.MeridianNetState();
assert.strictEqual(state.online, true, "normal internet returns when all three gates allow it");
assert.strictEqual(context.MeridianOffline("https://example.com"), "");
nativeHard = true; hard = false;
state = context.MeridianNetState();
assert.strictEqual(state.hard, true, "the native Core service state overrides a stale preference snapshot");
assert.strictEqual(state.online, false);
nativeHard = false; hard = true;
state = context.MeridianNetState();
assert.strictEqual(state.hard, false, "an observed native inactive state takes precedence over stale suite data");
assert.strictEqual(state.online, true);
assert(native.includes('NetMasterPolicy.online(app, family, hardOffline)') &&
  native.includes('.put("hard", hard)'), "the native network gate and bridge state include Core's hard-offline state");
assert(native.includes("VpnRoutePolicy.localHost(VpnRoutePolicy.hostOf(u))"), "native and VPN route policy share one local-host classifier");
console.log("all passed");
