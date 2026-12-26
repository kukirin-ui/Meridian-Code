/* The Morning Radar costs a page nothing (2026-12-26). Every start of Chat, Parallel and NullCloud searched the whole
   library in Core once per news item, twice over, with the page standing still, and Chat did it again at every drawing.
   Here Core counts what it is asked: no search may come from the page, with any number of items.
   node tools/check/test_stations.js care/pulse */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const root = path.join(__dirname, "..", "..", ".."), read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const now = Date.now(), items = {};
for (let i = 0; i < 240; i++) items["k" + i] = JSON.stringify({ title: "News " + i, url: "https://example.org/" + i, text: "words ".repeat(40), at: now - i * 60000, seen: now,
  near: i === 200 ? { id: "MRD-1", cover: 1, score: 30 } : i % 2 ? {} : undefined });
const n = { list: 0, get: 0, search: 0 }, rows = {}, on = {};
const W = {
  MeridianData: { available: () => "1", list: (ns) => { if (ns === "radar.item") n.list++; return ns === "radar.item" ? JSON.stringify(items) : "{}"; }, get: (ns, k) => { n.get++; return rows[ns + "/" + k] || ""; }, put: (ns, k, v) => { rows[ns + "/" + k] = v; return "ok"; } },
  MERIDIAN_KNOWLEDGE_DATA: { cards: [{ id: "MRD-1", status: "proven", body: "- **Branch:** 1.1 X", qa: [] }] },
  MeridianKnowledge: { search: () => { n.search++; return []; }, card: (id) => (id === "MRD-1" ? { id } : null) },
  MeridianCards: { branchOf: () => ({ id: "1.1", name: "1.1 X" }), provenRuns: () => ({}) },
  addEventListener: (e, f) => { (on[e] = on[e] || []).push(f); }
};
let hour = 9;
class Clock extends Date { getHours() { return hour; } }
W.window = W; W.document = { readyState: "loading", addEventListener() { } }; W.setTimeout = () => 0; W.Date = Clock;
vm.createContext(W); vm.runInContext(read("care/pulse/web/meridian-pulse.js"), W);
const P = W.MeridianPulse;
const r = P.radar(3), b = P.brief(); P.advice(); P.morning();
ok(n.search === 0, "240 items: the page asks Core for no search at all", n.search);
ok(n.list === 1, "the items are read in one call and shared by all who show them", n.list);
ok(r.length === 3 && r[0].key === "k200" && r[0].branch && r[0].branch.id === "1.1", "an item close to the library comes first, with its branch, from what NullCloud wrote into it", JSON.stringify(r[0]));
ok(b.due === true && P.due() === true && b.lines.length > 0, "after 05:00 a brief waits");
P.briefSeen(); n.list = n.get = 0;
ok(P.due() === false && n.list === 0 && n.get === 1, "once seen today, asking again is one small read", n.list + " " + n.get);
delete rows["radar.meta/brief"]; hour = 3; n.list = n.get = 0;
ok(P.due() === false && n.list + n.get === 0, "before 05:00 nothing is read");
delete items.k200; (on["meridian-radar"] || []).forEach((f) => f());
ok(P.radar(1)[0].key !== "k200", "fresh news shows at once");
const java = read("fetch/studio/src/android/java/com/meridian/nullcloud/NcRadar.java"), studio = read("fetch/studio/src/android/java/com/meridian/nullcloud/NcStudio.java");
ok(/KEEP = 7 \* DAY/.test(java) && /MOST = 240/.test(java) && /now - at > KEEP\) continue;/.test(java), "the list has an end: seven days, at most 240, nothing older taken in");
ok(/"engine\.pack"/.test(java) && /if \(o\.has\("near"\)\) continue;/.test(java) && /NcRadar\.rank\(app\)/.test(studio), "NullCloud ranks each item once, on its own thread");
ok(!/body = \{ start: st \|\|/.test(read("front/chat/web/chat-front-chat.js")) && /body\[d\[0\]\]\(\)/.test(read("front/chat/web/chat-front-chat.js")), "Chat fills only the drawer that is open");
ok(/requestIdleCallback\(go/.test(read("front/shell/web/meridian-deck.js")), "the toolbar's orb looks for the brief when the page is idle");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
