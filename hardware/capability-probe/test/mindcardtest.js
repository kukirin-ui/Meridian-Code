#!/usr/bin/env node
"use strict";
const assert = require("assert");
const { toCard } = require("../web/mind-card.js");
const { probe } = require("../web/capability-probe.js");

function run() {
  var cap = probe({ ramTotalMb: 8192, avfSupported: true });
  var card = toCard(cap, "test-device");

  assert.strictEqual(card.kind, "card");
  assert.strictEqual(card.title, "device-capability");
  assert.strictEqual(card.trust, "OBSERVED");
  assert.ok(card.tags.indexOf("capability") !== -1);
  assert.ok(card.tags.indexOf("test-device") !== -1);
  assert.strictEqual(card.meta.schema, "meridian.capability.v1");
  assert.strictEqual(card.meta.source, "hardware/capability-probe");

  var parsed = JSON.parse(card.body);
  assert.strictEqual(parsed.schema, "meridian.capability.v1");
  assert.strictEqual(parsed.avf.value, true);

  console.log("mind-card tests passed");
}

run();
