#!/usr/bin/env node
"use strict";
const assert = require("assert");
const { compare } = require("../web/selftest-entry.js");
const { probe } = require("../web/capability-probe.js");

function run() {
  var a = probe({ ramTotalMb: 8192, avfSupported: true, npuPresent: false });
  var b = probe({ ramTotalMb: 8192, avfSupported: true, npuPresent: false });
  var same = compare(a, b);
  assert.strictEqual(same.ok, true);
  assert.strictEqual(same.drift.length, 0);
  assert.strictEqual(same.trust, "OBSERVED");

  var c = probe({ ramTotalMb: 4096, avfSupported: false });
  var diff = compare(a, c);
  assert.strictEqual(diff.ok, false);
  assert.ok(diff.drift.length >= 1);
  assert.ok(diff.drift.some(function (d) { return d.path === "ram.totalMb"; }));

  console.log("selftest-entry tests passed");
}

run();
