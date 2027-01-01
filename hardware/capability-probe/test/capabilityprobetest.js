#!/usr/bin/env node
"use strict";
const assert = require("assert");
const { probe } = require("../web/capability-probe.js");

function run() {
  // empty input → everything unknown except cpu always present
  var empty = probe({});
  assert.strictEqual(empty.schema, "meridian.capability.v1");
  assert.strictEqual(empty.ram.totalMb.status, "unknown");
  assert.strictEqual(empty.avf.status, "unknown");
  assert.strictEqual(empty.backends.cpu.status, "observed");
  assert.strictEqual(empty.backends.cpu.value, true);
  assert.strictEqual(empty.backends.npu.status, "unknown");
  assert.strictEqual(empty.degraded.labsAvf.value, true); // unknown avf → degraded true

  // valid readings
  var full = probe({
    ramTotalMb: 12288,
    ramFreeMb: 4096,
    avfSupported: true,
    vulkanPresent: true,
    openclPresent: false,
    npuPresent: true,
    thermalC: 42.5,
    processLimit: 512,
    page16k: true,
    socFamily: "exynos-2600"
  });
  assert.strictEqual(full.ram.totalMb.value, 12288);
  assert.strictEqual(full.ram.freeMb.value, 4096);
  assert.strictEqual(full.ram.usedPct.value, 67);
  assert.strictEqual(full.avf.value, true);
  assert.strictEqual(full.backends.npu.value, true);
  assert.strictEqual(full.backends.opencl.value, false);
  assert.strictEqual(full.thermalC.value, 42.5);
  assert.strictEqual(full.socFamily.value, "exynos-2600");
  assert.strictEqual(full.degraded.labsAvf.value, false);
  assert.strictEqual(full.degraded.largeModels.status, "unknown"); // 12 GB is enough

  // low RAM forces large-models degraded
  var low = probe({ ramTotalMb: 4096, ramFreeMb: 1024 });
  assert.strictEqual(low.degraded.largeModels.value, true);

  // garbage does not become a number
  var bad = probe({ ramTotalMb: "abc", thermalC: -5, avfSupported: "maybe" });
  assert.strictEqual(bad.ram.totalMb.status, "unknown");
  assert.strictEqual(bad.thermalC.status, "unknown");
  assert.strictEqual(bad.avf.status, "unknown");

  console.log("capability-probe tests passed");
}

run();
