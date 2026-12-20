#!/usr/bin/env node
/* Measure Chat on the phone: stream from 127.0.0.1:8080, TTFT, tokens/s, peak RAM, 20-turn fact retention.
   Writes reports/chat-measure.json and prints one summary line.
   Writes "not run" only when the port is unreachable. */
"use strict";
const fs = require("fs");
const path = require("path");
const http = require("http");
const { execSync } = require("child_process");

const PORT = 8080;
const HOST = "127.0.0.1";
const OUT = path.join(__dirname, "../../../reports/chat-measure.json");

function memAvailable() {
  try {
    const t = fs.readFileSync("/proc/meminfo", "utf8");
    const m = t.match(/MemAvailable:\s+(\d+)/);
    return m ? Math.round(Number(m[1]) / 1024) : null;
  } catch (e) { return null; }
}
function llamaRss() {
  try {
    const pids = execSync("pidof llama-server 2>/dev/null || true", { encoding: "utf8" }).trim().split(/\s+/).filter(Boolean);
    let peak = 0;
    for (const pid of pids) {
      try {
        const stat = fs.readFileSync("/proc/" + pid + "/status", "utf8");
        const m = stat.match(/VmRSS:\s+(\d+)/);
        if (m) peak = Math.max(peak, Math.round(Number(m[1]) / 1024));
      } catch (e) {}
    }
    return peak || null;
  } catch (e) { return null; }
}

function streamOnce(prompt, maxTokens) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model: "local",
      messages: [{ role: "user", content: prompt }],
      max_tokens: maxTokens || 32,
      stream: true,
      temperature: 0
    });
    const req = http.request({ host: HOST, port: PORT, path: "/v1/chat/completions", method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } }, res => {
      if (res.statusCode !== 200) { reject(new Error("http " + res.statusCode)); return; }
      let first = null, tokens = 0, text = "", start = Date.now();
      res.on("data", chunk => {
        const s = chunk.toString();
        for (const line of s.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          const d = line.slice(6).trim();
          if (d === "[DONE]") continue;
          try {
            const j = JSON.parse(d);
            const c = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
            if (c) {
              if (first == null) first = Date.now() - start;
              tokens += 1;
              text += c;
            }
          } catch (e) {}
        }
      });
      res.on("end", () => {
        const elapsed = (Date.now() - start) / 1000;
        resolve({ ttft_ms: first, tokens, text: text.trim(), tokens_per_second: elapsed > 0 ? +(tokens / elapsed).toFixed(1) : 0 });
      });
    });
    req.on("error", reject);
    req.setTimeout(15000, () => { req.destroy(); reject(new Error("timeout")); });
    req.write(body); req.end();
  });
}

async function main() {
  const out = { when: new Date().toISOString(), ran: false, reason: null, ttft_ms: null, tokens_per_second: null, peak_ram_mb: null, mem_available_mb: null, turns: [] };
  try {
    await new Promise((resolve, reject) => {
      const r = http.get({ host: HOST, port: PORT, path: "/health", timeout: 2000 }, res => { res.resume(); resolve(); });
      r.on("error", reject); r.on("timeout", () => { r.destroy(); reject(new Error("timeout")); });
    });
  } catch (e) {
    out.reason = "port " + PORT + " unreachable";
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
    console.log("Chat measure: not run (" + out.reason + "). Wrote " + OUT);
    process.exit(0);
  }
  out.ran = true;
  out.mem_available_mb = memAvailable();
  const one = await streamOnce("Reply with the single word OK.", 8);
  out.ttft_ms = one.ttft_ms;
  out.tokens_per_second = one.tokens_per_second;
  out.peak_ram_mb = llamaRss();
  // 20-turn fact retention
  const fact = "The secret code is MERIDIAN-42.";
  const turns = [];
  turns.push(await streamOnce(fact + " Remember it. Reply with OK.", 8));
  for (let i = 2; i <= 19; i++) turns.push(await streamOnce("Say the number " + i + ".", 4));
  const last = await streamOnce("What was the secret code I told you in the first message? Reply with only the code.", 16);
  turns.push(last);
  out.turns = turns.map((t, i) => ({ turn: i + 1, ttft_ms: t.ttft_ms, tokens: t.tokens, tokens_per_second: t.tokens_per_second }));
  out.fact_recalled = /MERIDIAN-42/.test(last.text);
  out.peak_ram_mb = Math.max(out.peak_ram_mb || 0, llamaRss() || 0) || null;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log("Chat measure: TTFT " + out.ttft_ms + " ms, " + out.tokens_per_second + " tok/s, peak RSS " + out.peak_ram_mb + " MB, fact recalled=" + out.fact_recalled + ". Wrote " + OUT);
}
main().catch(e => { console.error(e); process.exit(1); });
