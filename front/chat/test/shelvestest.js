/* the start screen's drawers (chat-front-chat.js drawers, 2026-12-13): Start, Status and This morning, one under another,
   one open at a time and remembered; This morning shows the Morning Radar NullCloud collects (meridian-pulse.js), a tap
   puts the news in the message box (nothing is sent), and with no news it opens NullCloud to collect them.
   node tools/check/test_stations.js front/chat */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
a.run("MeridianPage.stub('chat.portwin', { modelOf: function () { return null; }, state: function () { return { k: 'down' }; } }); X.choice = 'local';");
a.run("window.__opened = []; window.MeridianPhone = { appInstalled: function () { return false; }, openScreen: function (p, w) { window.__opened.push(p + ' ' + w); } };");
a.run("window.__items = []; window.__seen = 0; window.MeridianPulse = { radar: function (n) { return window.__items.slice(0, n); }, radarState: function () { return null; }, radarSeen: function () { window.__seen++; } };");
a.run("openDrawer = 'start'");
let h = String(a.run("drawers()"));
ok((h.match(/class="x-shead"/g) || []).length === 3 && h.indexOf('data-xshelf="start"') < h.indexOf('data-xshelf="status"') && h.indexOf('data-xshelf="status"') < h.indexOf('data-xshelf="morning"'), "three drawers, top to bottom: Start, Status, This morning");
ok((h.match(/class="x-sbody"/g) || []).length === 1 && /aria-expanded="true" aria-controls="xd-start"/.test(h), "one open (Start), with aria-expanded for TalkBack");
a.run("openDrawer = 'status'"); h = String(a.run("drawers()"));
ok(/data-xshort="models"/.test(h) && /data-xshort="projects"/.test(h), "Status holds the four tiles (Model, llama.cpp, Core, Project)");
a.run("openDrawer = 'morning'"); h = String(a.run("drawers()"));
ok(/NullCloud has not collected the news yet/.test(h) && /data-xnews="fetch"/.test(h), "no news yet: it says so and offers Collect now");
a.run("window.__items = [{ title: 'llama.cpp b6000 adds a faster Vulkan path', url: 'https://github.com/ggml-org/llama.cpp/releases/tag/b6000', src: '', isNew: true }, { title: 'Qwen3.5 small models', url: 'https://www.example.org/q', src: 'Example' }]");
h = String(a.run("drawers()"));
ok((h.match(/data-xnews="\d"/g) || []).length === 2 && /github\.com · new/.test(h) && /Example/.test(h), "the Radar's top news, each with its source", h.slice(0, 200));
a.run("draft = ''; busy = false; newsAsk(morningItems()[0])");
ok(/^Explain this news for me/.test(a.run("draft")) && /b6000/.test(a.run("draft")) && a.run("busy") === false && a.run("window.__seen") === 1, "a tap puts the news in the message box and marks the Radar seen; nothing is sent");
const src = fs.readFileSync(path.join(__dirname, "..", "web", "chat-front-chat.js"), "utf8");
ok(/MeridianPhone\.openScreen\("com\.meridian\.nullcloud", "radar"\)/.test(src) && /localStorage\.setItem\("x-shelf", openDrawer\)/.test(src), "Collect now opens NullCloud's radar; the open drawer is remembered");
const nc = fs.readFileSync(path.join(__dirname, "..", "..", "nullcloud", "web", "index.html"), "utf8");
ok(/radar: function \(\) \{ try \{ if \(window\.MeridianStudio && MeridianStudio\.radar\) MeridianStudio\.radar\("now"\)/.test(nc), "NullCloud answers meridian://open/radar by collecting the news now");
const css = fs.readFileSync(path.join(__dirname, "..", "web", "chat.css"), "utf8");
ok(/\.x-shead\{[^}]*min-height:calc\(48px \/ var\(--fs-zoom, \.8\)\)!important/.test(css), "each drawer head is 48 dp at any pinch zoom");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
