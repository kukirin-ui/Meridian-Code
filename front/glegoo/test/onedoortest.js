#!/usr/bin/env node
/* GleGoo's promises, read from its own files: one class opens connections and only to Google, no family permission, no secret to the page or a log. */
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert"), A = path.join(__dirname, "..");
const all = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? all(path.join(d, e.name)) : [path.join(d, e.name)]);
const java = all(path.join(A, "src")).filter((f) => f.endsWith(".java") && !f.includes(path.join("src", "test"))), rd = (f) => fs.readFileSync(f, "utf8");
const opens = java.filter((f) => /openConnection|new Socket\(|HttpClient|SocketFactory|OkHttp|DatagramSocket/.test(rd(f))).map((f) => path.basename(f));
assert.deepStrictEqual(opens, ["Http.java"]); console.log("ok   only Http opens a connection");
assert.ok(/googleapis\\\\\.com/.test(rd(java.find((f) => f.endsWith("Http.java")))) && /setInstanceFollowRedirects\(false\)/.test(rd(java.find((f) => f.endsWith("Http.java"))))); console.log("ok   it knows Google's doors and follows no redirect");
const m = rd(path.join(A, "src/android/AndroidManifest.xml"));
assert.deepStrictEqual([...m.matchAll(/uses-permission android:name="([^"]+)"/g)].map((x) => x[1]), ["android.permission.INTERNET", "com.meridian.permission.GLEGOO"]); console.log("ok   it asks for the internet and Google's door, and for nothing of the family");
assert.ok(/allowBackup="false"/.test(m) && !/<(service|receiver)/.test(m)); console.log("ok   nothing runs behind the owner's back and nothing goes into a backup");
const prov = [...m.matchAll(/<provider [^>]*>/g)].map((x) => x[0]), count = rd(java.find((f) => f.endsWith("Counter.java")));
assert.ok(prov.length === 1 && /android:permission="com\.meridian\.permission\.GLEGOO"/.test(prov[0]) && /"com\.meridian\.core"\.equals\(getCallingPackage\(\)\)/.test(count) && /a, false\)/.test(count)); console.log("ok   only Core may ask for the other apps, and it can never say that the owner agreed");
const web = all(path.join(A, "web")).filter((f) => /\.(js|html)$/.test(f)).map(rd).join("\n");
assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|EventSource|https?:\/\/(?!www\.w3\.org)/.test(web)); console.log("ok   the page opens no connection and holds no address");
const desk = rd(java.find((f) => f.endsWith("Desk.java"))), st = desk.slice(desk.indexOf("Map<String, Object> state()"), desk.indexOf("private String url("));
assert.ok(!/access|refresh|secret/.test(st.replace(/\/\*[\s\S]*?\*\//g, ""))); console.log("ok   the page is told that it is signed in, never with what");
assert.ok(!java.some((f) => /Log\.[a-z]\([^;]*(token|secret|verifier|code\b|body)/i.test(rd(f)))); console.log("ok   no log line names a token, a secret or a text");
const core = rd(path.join(A, "..", "..", "core/google/src/main/java/meridian/core/google/GoogleDoors.java")), doors = [...core.matchAll(/\{ "([a-z]+)", "[^"]*", "([^"]*)", "[^"]*", "(\w+)", "(\w*)" \}/g)].map((x) => x.slice(1)), sign = rd(path.join(A, "src/main/java/meridian/glegoo/SignIn.java"));
assert.strictEqual(doors.length, 88); for (const [id, , , open] of doors) if (!open && id !== "gemini") assert.ok(new RegExp('case "' + id + '"|\\{ "' + id + '", |[" ]' + id + '[ "]').test(sign), id + " has no permission to ask for"); console.log("ok   every door that needs an account has its permission");
const confirm = rd(path.join(A, "../shell/src/main/java/com/meridian/shell/NativeConfirm.java")).match(/c\("google\.rule"[^;]*oneOf\("service", ([^)]*)\)/)[1].match(/[a-z]+/g); assert.deepStrictEqual(confirm.sort(), [...new Set(doors.map((d) => d[2] === "cloud" ? "cloud" : d[0]).concat("meridian"))].sort()); console.log("ok   Core's own window knows the same services as Core's list");
assert.ok(/key never|goes along in a header/.test(rd(java.find((f) => f.endsWith("Http.java")))) && !/[?&]key=/.test(java.map(rd).join(""))); console.log("ok   Gemini's key never stands in an address");
console.log("all passed");
