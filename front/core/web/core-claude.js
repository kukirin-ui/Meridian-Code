/* CORE_CLAUDE  core-claude.js: Core's Claude category. Claude is the agent Meridian is built with, and over Online access
   it can also use the phone. Three pages, nothing on them made up:
     - Connection: is Claude in now, and for how long may it use the apps (Core's online.status)
     - What it did: every step of the last visit with its time and how it ended (online.trip; what was typed is not kept)
     - Found: faults of Meridian that Claude saw on the phone, and the version that repaired each
     CoreClaude.link(s) / did(t, all) / found(open) -> html     s = online.status, t = online.trip
     CoreClaude.isClaude(name)                                  by the name the agent signed in with */
(function (W) {
  "use strict";
  if (W.CoreClaude) return;
  /* version, what the owner saw, what it was. "" = still open. A line gets its version in the same change that repairs it. */
  var FOUND = [
    ["4.2.2", "No model started", "The file's facts reached Core without their beginning, so every model was refused."],
    ["4.2.2", "Setup did nothing on mobile data", "Its question was missing from Core's list of allowed questions."],
    ["4.2.2", "The microphone stayed on", "One tap kept listening. Now a tap is one sentence."],
    ["4.2.2", "\"Memory critical\" with 61% free", "Core showed its own memory as if it were the phone's."],
    ["4.2.2", "What's new and Aurora opened on top of each other", "Aurora now waits until it is closed."],
    ["4.2.2", "Aurora covered the page", "She shrinks to her buttons and the field while you work."],
    ["4.2.2", "Answers of buttons were easy to miss", "They now stand in Core's footer."],
    ["", "Health shows one fault as several cards", "And the number above them does not match."],
    ["", "Some values in EZ Mode are old", "Battery, storage and memory do not follow the live readings."],
    ["", "The school does not say what it skipped", "41 tasks were not tried because their tools are missing."],
    ["", "Media's first picture is small and dark", ""],
    ["", "Gaming shows the GPU at 0%", "Without a reading it should show a gap."],
    ["", "Other apps' notifications show in pictures", "A picture for an agent should leave them out."]
  ];
  var WORDS = { phone_look: "Looked at the screen", phone_touch: "Touched the screen", phone_record: "Filmed the screen", phone_status: "Read the phone's state", phone_action: "Did a phone action", app_open: "Opened an app", app_stop: "Stopped an app", app_log: "Read an app's log",
    app_list: "Listed the apps", app_install: "Installed an app", app_remove: "Removed an app", run_command: "Ran a command", run_code: "Ran a program", self_test: "Ran Self-Test", system_health: "Read Health", switches: "Used the switches", back_to_chat: "Brought you back to the chat",
    open_link: "Opened a link", fix_code: "Used the Fixer", write_file: "Wrote a file", look_up: "Searched the library", project_job: "Worked in the project", wait_for: "Waited" };
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function box(title, inner, aside) { return '<div class="u-box"><h3>' + esc(title) + (aside ? "<span>" + esc(aside) + "</span>" : "") + "</h3>" + inner + "</div>"; }
  function kv(rows) { return '<dl class="u-kv">' + rows.filter(function (r) { return r[1] !== "" && r[1] != null; }).map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd>"; }).join("") + "</dl>"; }
  function btn(attrs, text, pri) { return '<button type="button" class="tw-b' + (pri ? " pri" : "") + '" ' + attrs + ">" + esc(text) + "</button>"; }
  function acts(h) { return '<div class="tw-acts">' + h + "</div>"; }
  function note(t) { return '<div class="u-note">' + esc(t) + "</div>"; }
  function row(good, title, right, why) {
    return '<li class="' + (good === true ? "ok" : good === false ? "no" : "wait") + '"><b>' + esc(title) + "</b><span>" + esc(right) + "</span>" + (why ? "<i>" + esc(why) + "</i>" : "") + "</li>";
  }
  /* what a step was about, in words: "do=tap x=219 y=640" is "tap at 219, 640" */
  function about(x) { return String(x.what || "").replace(/\bdo=/, "").replace(/\bx=(\S+) y=(\S+)/, "at $1, $2").replace(/\b(app|chat|key)=/g, "").replace(/\b(text|command|url|find)=\((\d+ characters)\)/g, "$1 of $2"); }
  function isClaude(name) { return /claude/i.test(String(name || "")); }
  function long(ms) { ms = Number(ms) || 0; return ms < 1000 ? Math.round(ms) + " ms" : ms < 60000 ? (ms / 1000).toFixed(1) + " s" : Math.floor(ms / 60000) + " min " + Math.round(ms % 60000 / 1000) + " s"; }
  function when(at) { var d = new Date(Number(at)), p = function (n) { return (n < 10 ? "0" : "") + n; }; return Number(at) > 0 ? p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds()) : ""; }

  function link(s) {
    if (!s) return box("Claude", kv([["Connection", "Asking Core…"]]));
    var mine = s.on ? (s.agents || []).filter(function (a) { return isClaude(a.name); }) : [], h;
    if (mine.length) h = mine.map(function (a) {
      return kv([["Connection", "Claude is in"], ["May use the apps", a.hands ? "for " + a.hands + " min more" : "only after your Allow"], ["Calls so far", String(a.calls)], ["Answers go to", a.host]])
        + acts(btn('data-go="claudedid"', "What it did", true) + btn('data-online-revoke="' + esc(a.grant) + '"', "Send out"));
    }).join("");
    else h = kv([["Connection", s.on ? "Online access is on, Claude is not in" : "Claude is not connected"]])
      + note(s.on ? "Add the address from Online as a custom connector in Claude, then allow the number it shows." : "Switch on Online access and give Claude the address. It is new each time.")
      + acts(btn('data-go="online"', "Open Online", true));
    if (s.question || (s.waiting || []).length) h += note("Something waits for your answer.") + acts(btn('data-go="online"', "See the question", true));
    return box("Claude", h, mine.length ? "connected" : "")
      + box("Built by two", '<p class="u-duo"><b>Alen Požun</b> decides what Meridian is and how it feels.<br><b>Claude</b> writes, measures and repairs it with him.</p>' + note("Claude is made by Anthropic. Meridian is not an Anthropic product."));
  }

  function did(t, all) {
    if (!t) return box("What it did", kv([["Steps", "Asking Core…"]]));
    if (t.ok === false) return box("What it did", '<div class="tw-empty"><b>Core did not say</b><span>' + esc(t.why) + "</span></div>");
    var d = t.trip, l = d && d.list || [];
    if (!d || !d.steps) return box("What it did", '<div class="tw-empty"><b>Nothing yet</b><span>When an agent uses this phone, each of its steps stands here.</span></div>');
    var deg = function (n) { return Number(n).toFixed(1) + " °C"; }, some = all ? l : l.slice(0, 6);
    return box(t.live ? "This visit" : "The last visit", kv([["Steps", d.steps + (d.failed ? ", " + d.failed + " failed" : ", none failed")], ["Lasted", long(d.ms)],
        ["Battery", d.hotMost == null ? "" : deg(d.hotFirst) + " at first, " + deg(d.hotMost) + " at most"], ["Least free memory", d.memLow == null ? "" : (d.memLow / 1024).toFixed(1) + " GB"], ["Clocks held down", d.held == null ? "" : "up to " + Math.round(d.held * 100) + "%"]]), t.live ? "now" : "")
      + box("Steps", '<ul class="u-steps">' + some.map(function (x) {
        return row(!!x.ok, WORDS[x.tool] || String(x.tool).replace(/_/g, " "), [when(x.at), long(x.ms)].filter(Boolean).join(" · "), [isClaude(x.who) || !x.who ? "" : x.who, about(x), x.ok ? "" : x.why].filter(Boolean).join(" · "));
      }).join("") + "</ul>" + (l.length > 6 ? acts(btn('data-claude-all="1"', all ? "Show the newest 6" : "Show " + l.length)) : ""), "newest first");
  }

  function found(open) {
    var done = FOUND.filter(function (f) { return f[0]; }), left = FOUND.filter(function (f) { return !f[0]; }), l = open ? left : done;
    return box("Found on the phone", '<div class="tw-acts">' + btn('data-claude-open="0" aria-pressed="' + !open + '"', "Repaired " + done.length, !open) + btn('data-claude-open="1" aria-pressed="' + !!open + '"', "Still open " + left.length, !!open) + "</div>"
      + '<ul class="u-steps">' + l.map(function (f) { return row(f[0] ? true : null, f[1], f[0], f[2]); }).join("") + "</ul>");
  }
  W.CoreClaude = { link: link, did: did, found: found, isClaude: isClaude, FOUND: FOUND };
})(typeof window === "undefined" ? globalThis : window);
