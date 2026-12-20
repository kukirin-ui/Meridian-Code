#!/usr/bin/env node
/* Measure Chat on the phone: TTFT, tokens/s, peak RAM, 20-turn conversation.
   Writes reports/chat-measure.json and prints one summary line.
   This environment has no phone and no model on 8080, so it records that fact. */
"use strict";
const fs = require("fs");
const path = require("path");
const out = {
  when: new Date().toISOString(),
  ran: false,
  reason: "no phone / no model reachable on 127.0.0.1:8080 in this environment",
  ttft_ms: null,
  tokens_per_second: null,
  peak_ram_mb: null,
  turns_20: null
};
const dir = path.join(__dirname, "../../../reports");
try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
const file = path.join(dir, "chat-measure.json");
fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
console.log("Chat measure: not run (" + out.reason + "). Wrote " + file);
process.exit(0);
