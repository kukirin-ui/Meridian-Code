/* Labs › Android VM (meridian-vm-lab.js) in Parallel's assembled page: each step shows only when the one before it is
   done, the permissions are asked from Core's typed operation vm.grant and nothing else, and the page names no file,
   URL or command. node tools/check/test_stations.js lab/vm */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-vm-lab.js"), "utf8");
const ops = fs.readFileSync(path.join(__dirname, "..", "..", "..", "phone", "elevation", "src", "main", "java", "meridian", "phone", "elevation", "Ops.java"), "utf8");

const asked = [...src.matchAll(/"(vm\.[a-z]+)"/g)].map((m) => m[1]);
ok(asked.length === 2 && asked.every((o) => new RegExp('case "' + o.replace(".", "\\.") + '"').test(ops)), "the page asks Core only vm.grant and vm.revoke, and Core knows both", asked.join(" "));
ok(!/https?:|\/sdcard|\/data\/|vmlinuz|initramfs-virt|\bpm grant\b.*\+/.test(src.replace(/^\/\*[\s\S]*?\*\//, "")), "the page names no URL, file or command of its own");

const a = K.app("parallel");
function view(probe, status) {
  a.run("window.MeridianVm = { probe: function () { return " + JSON.stringify(JSON.stringify(probe)) + "; }, status: function () { return "
    + JSON.stringify(JSON.stringify(status)) + "; }, console: function () { return '{\"next\":0,\"missed\":0,\"lines\":[]}'; } };");
  return a.run("MeridianVmLab.html()");
}
const idle = { guest: { name: "alpine-3.25.0-virt", ready: false, preparing: false, step: "", error: "", done: 0, total: 20411084 }, vm: { phase: "IDLE", why: "" } };
const base = { sdk: 36, feature: true, manager: true, nonProtectedVm: true };
let h = view(Object.assign({}, base, { state: "NO_FEATURE", ready: false, unsupported: true, why: "This phone does not declare it." }), idle);
ok(/This phone does not declare it\./.test(h) && !/data-vml="allow"/.test(h), "a phone without AVF says why and offers nothing more");
h = view(Object.assign({}, base, { state: "NEEDS_GRANT", ready: false, unsupported: false, why: "" }), idle);
ok(/data-vml="allow"/.test(h) && /data-needs="shell"/.test(h) && !/data-vml="prepare"/.test(h), "without the permissions only Allow shows, and only with Core's helper");
h = view(Object.assign({}, base, { state: "READY", ready: true, unsupported: false, why: "" }), idle);
ok(/data-vml="prepare"/.test(h) && !/data-vml="start"/.test(h), "with the permissions the guest is downloaded before a VM can start");
const ready = JSON.parse(JSON.stringify(idle)); ready.guest.ready = true;
h = view(Object.assign({}, base, { state: "READY", ready: true, unsupported: false, why: "" }), ready);
ok(/data-vml="start"/.test(h) && /id="vmlcon"/.test(h), "a downloaded guest can be started and its console has its place");
const running = JSON.parse(JSON.stringify(ready)); running.vm.phase = "RUNNING";
h = view(Object.assign({}, base, { state: "READY", ready: true, unsupported: false, why: "" }), running);
ok(/data-vml="stop"/.test(h) && !/data-vml="start"/.test(h) && /data-vml="revoke"[^>]*disabled/.test(h), "a running VM can be stopped, not started twice, and its permissions stay while it runs");
a.run("delete window.MeridianVm;");
ok(/no VM bridge/.test(a.run("MeridianVmLab.html()")), "a build without the bridge says so and runs nothing");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
