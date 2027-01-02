#!/usr/bin/env node
"use strict";
const assert = require("assert");
const { hint } = require("../web/capability-contract.js");

function run() {
  // empty → no claim
  var empty = hint({});
  assert.strictEqual(empty.preferSmallerModels, false);
  assert.strictEqual(empty.labsAvfAvailable, false);
  assert.strictEqual(empty.evidenceRequired, true);
  assert.strictEqual(empty.reason, "no capability data");

  // low RAM
  var low = hint({
    ram: { totalMb: { value: 4096, status: "observed" } },
    degraded: { largeModels: { value: true, status: "observed" } }
  });
  assert.strictEqual(low.preferSmallerModels, true);
  assert.ok(low.reason.indexOf("low RAM") !== -1);

  // AVF present
  var avf = hint({
    avf: { value: true, status: "observed" },
    ram: { totalMb: { value: 12000, status: "observed" } }
  });
  assert.strictEqual(avf.labsAvfAvailable, true);
  assert.strictEqual(avf.preferSmallerModels, false);

  // unknown stays non-claiming
  var unk = hint({
    avf: { value: null, status: "unknown" },
    degraded: { largeModels: { value: null, status: "unknown" } }
  });
  assert.strictEqual(unk.labsAvfAvailable, false);
  assert.strictEqual(unk.preferSmallerModels, false);

  console.log("capability-contract tests passed");
}

run();
