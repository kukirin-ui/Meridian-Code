/* MERIDIAN_GUIDE  meridian-guide.js: how to use Meridian. In Core it is about all of it: it asks first (what are you, what do you
   want to get done) and then leads there one step at a time, on the real pages; it is not a text about them. In another app
   it is about that app alone: what can be done there and how it works, with one button to the whole guide in Core. (The
   owner, 28 December, before a list of everything Meridian does: "why is this in Gaming?")

     Start    who you are (the Career Library's professions and a few everyday ones) puts the goals in order and gives three
              first questions; a goal is a way of two or three steps, each with a button that goes to its page or tries it.
              While a way goes on, a small bar at the bottom says the step; in another app the way goes on there.
     How      this app and the four others in a few sentences each
     Say      what Aurora understands, by kind; a tap says it to her

     MeridianGuide.open(tab)     tab: "start" | "how" | "say"
     MeridianGuide.GOALS, WHO, SAY, HOW      the content (the tests hold it against the engines and the library)
     any button with data-guide opens it (data-guide="say" on that tab)
   Kept in Core's shared data (aurora/work: what the owner said he is; aurora/way: the way he is on), so every app knows it. */
MeridianPage.provide("shell.guide", function () { return window.MeridianGuide; });
(function (W) {
  "use strict";
  if (W.MeridianGuide) return;
  var D = W.document, APP = String(W.MERIDIAN_APP || (D && D.documentElement && D.documentElement.getAttribute && D.documentElement.getAttribute("data-family")) || "core");
  if (!/^(chat|gaming|parallel|nullcloud)$/.test(APP)) APP = "core";
  var PKG = { core: "com.meridian.core", chat: "com.meridian.chat", gaming: "com.meridian.shell.gaming", parallel: "com.meridian.parallel", nullcloud: "com.meridian.nullcloud" };
  var NAME = { core: "Core", chat: "Chat", gaming: "Gaming", parallel: "Parallel", nullcloud: "NullCloud" };

  /* a step: [app, the button on that app's screen ("" = the app itself), what to do there, a sentence for Aurora that does it] */
  var GOALS = [
    { id: "talk", t: "Talk to an AI, offline", s: [["core", "Models", "A model has to run on this phone. Press Start on one that is here."], ["chat", "Chat", "Write a question and send it. The answer is made on this phone, also without internet."]] },
    { id: "write", t: "Make a program or a page", s: [["parallel", "Coder", "Say what you want in one sentence. Meridian writes it, runs it and shows you what passed."]] },
    { id: "fix", t: "Repair code or an error", s: [["parallel", "Fixer", "Paste the code and the error. It is repaired in a sandbox, and you get it only when it works."]] },
    { id: "read", t: "Read a page or a PDF for me", s: [["nullcloud", "Read a link", "Paste a link or pick a PDF. You get a clean text, and a summary when a model runs."]] },
    { id: "game", t: "Play smoother and cooler", s: [["gaming", "Tools", "Open Game profiles and pick your game. Meridian finds the settings that hold its speed with the least heat."]] },
    { id: "slow", t: "Why is my phone slow or hot?", s: [["*", "", "Aurora reads heat, memory and load now and says what is wrong.", "Why is my phone slow?"]] },
    { id: "draw", t: "Make a picture or a diagram", s: [["parallel", "Media", "Describe it. Pictures, icons, diagrams and small animations are made as code, on the phone."]] },
    { id: "agent", t: "Let Claude work on my phone", s: [["core", "Assistants", "Open Online access and switch it on, for one, two or eight hours."], ["core", "Assistants", "Give Claude the address. It asks you before it touches, runs or changes anything."]] },
    { id: "keep", t: "Let it remember what I know", s: [["*", "", "Tell Aurora in one sentence. Every model in Meridian uses it from then on.", "Remember that "], ["core", "Knowledge", "Everything it knows stands here. You can correct each card."]] },
    { id: "look", t: "Change how it looks", s: [["core", "Look", "Choose one look for all five apps. It changes when you press Save & Exit."]] }
  ];
  /* id (of the Career Library, or our own), name, the goals that come first, three first questions */
  var WHO = [
    ["SOFTWARE.ANDROID_DEVELOPER", "Android developer", ["write", "fix", "agent"], ["Make an android app that shows the battery level", "What happens to an activity when the screen turns?", "Why does my app stop in the background?"]],
    ["SOFTWARE.DEVELOPER", "Software developer", ["write", "fix", "agent"], ["Write a python script that renames my photos by date", "Explain this error to me", "How do I test a function without the network?"]],
    ["SOFTWARE.ANDROID_ON_DEVICE_AI_ENGINEER", "On-device AI engineer", ["talk", "write", "slow"], ["Which models are running?", "How does quantization change a model's answers?", "Write a benchmark script for a local model server"]],
    ["DIGITAL.WEB_DESIGNER", "Web designer", ["write", "draw", "read"], ["Make a landing page for my bakery", "What makes a page readable on a phone?", "Draw a diagram of a sign-up flow"]],
    ["MEDIA.MEDIA_PROGRAMMER", "Media programmer", ["draw", "write", "read"], ["Write a script that resizes pictures in a folder", "What is the difference between a codec and a container?", "Draw an animated logo with a circle"]],
    ["student", "Student", ["read", "talk", "draw"], ["Explain photosynthesis in five sentences", "Ask me ten questions about the Second World War", "Draw a diagram of the water cycle"]],
    ["gamer", "Gamer", ["game", "slow", "talk"], ["How hot is my phone?", "What makes a game drop frames?", "Free the memory"]],
    ["office", "Office and business", ["read", "talk", "keep"], ["Write a polite reminder for an unpaid invoice", "Sum up the page I give you", "Make a checklist for a new client"]],
    ["curious", "Just curious", ["talk", "slow", "draw"], ["What can you do?", "Tell me something about the phone I hold", "Draw a small house at night"]],
    ["SOFTWARE.PYTHON_DEVELOPER", "Python developer", ["write", "fix", "agent"], ["Write a python script that finds duplicate files", "Why is a bare except dangerous in Python?", "How do I test code that writes files?"]],
    ["AI.LLM_ENGINEER", "LLM engineer", ["talk", "write", "slow"], ["Which models are running?", "Is a bad answer a search fault or a model fault?", "When should I use temperature 0?"]],
    ["DATA.DATA_ANALYST", "Data analyst", ["write", "read", "draw"], ["Write a script that sums a CSV by month", "Why did my SUM double after a JOIN?", "What is the difference between WHERE and HAVING?"]],
    ["SOFTWARE.QA_TESTER", "Tester", ["write", "fix", "keep"], ["What must a good bug report say?", "Write tests for a function that checks a password", "When is an answer 401 and when 403?"]],
    ["SYSTEMS.LINUX_ADMINISTRATOR", "Linux administrator", ["fix", "write", "talk"], ["Why is chmod 777 dangerous?", "How do I read the log of the last boot?", "Write a script that warns when a disk is full"]],
    ["SYSTEMS.NETWORK_TECHNICIAN", "Network technician", ["slow", "talk", "write"], ["How do I work out the addresses of a /26?", "NXDOMAIN or SERVFAIL: what is the difference?", "Is my internet slow or my wifi?"]],
    ["SECURITY.SECURITY_ANALYST", "Security analyst", ["read", "talk", "write"], ["What do I ask first about a strange login?", "Tactic or technique in ATT&CK: what is the difference?", "Write a script that finds failed logins in a log"]],
    ["SERVICE.IT_SUPPORT_TECHNICIAN", "IT support", ["fix", "talk", "keep"], ["How do I fix a 169.254 address in Windows?", "DISM or sfc first?", "What do I write down before I pass a case on?"]],
    ["SERVICE.PC_REPAIR_TECHNICIAN", "PC repair", ["fix", "talk", "keep"], ["The fans spin but the screen stays black. What now?", "Which SMART values mean a disk is dying?", "How much thermal paste is right?"]],
    ["SERVICE.PHONE_REPAIR_TECHNICIAN", "Phone repair", ["fix", "talk", "keep"], ["What do I check before I open a phone?", "A phone came in with a swollen battery. What now?", "Is it still waterproof after a new screen?"]],
    ["LANGUAGE.TRANSLATOR", "Translator", ["read", "talk", "keep"], ["Translate the page I give you", "Why do letters turn into strange signs in a CSV?", "Why is 03/04/2026 a dangerous date?"]],
    ["BUSINESS.CUSTOMER_SUPPORT", "Customer support", ["talk", "keep", "read"], ["Write a calm answer to an angry customer", "What belongs in a note to the engineers?", "Say this in plain words"]]
  ], FIRST = 9, allWho = false;
  /* [kind, [[what to say, the same in Croatian, what happens]]] */
  var SAY = [
    ["Ask about the phone", [["How hot is my phone?", "Koliko je vruć mobitel?", "heat now"], ["How much memory is free?", "Koliko je slobodno memorije?", "free memory"], ["How much storage is left?", "Koliko je slobodnog prostora?", "free space"], ["Why is my phone slow?", "Zašto je mobitel spor?", "looks for the cause"]]],
    ["Do something on the phone", [["Free the memory", "Oslobodi memoriju", "closes what is not used"], ["Restart the wifi", "Resetiraj wifi", "off and on again"], ["Turn on battery saver", "Uključi štednju baterije", "asks you first"], ["Open developer settings", "", "Android's page"]]],
    ["Models", [["Which models are running?", "Koji modeli rade?", "every model port"], ["Start the model on 8081", "Pokreni model na 8081", "loads it"], ["Stop the model on 8081", "Zaustavi model na 8081", "frees its memory"]]],
    ["Make and repair", [["Write a python script that counts words in a file", "Napiši skriptu koja broji riječi u datoteci", "Parallel writes and tests it"], ["Draw a diagram of how wifi works", "Nacrtaj dijagram kako radi wifi", "Media draws it"], ["Fix this error: ", "Popravi ovu grešku: ", "add the error"]]],
    ["About Meridian", [["Is everything okay?", "", "Health in plain words"], ["What should I do first?", "", "the next useful thing"], ["What is this screen?", "", "explains the page"], ["Show me around", "", "her tour"]]],
    ["Remember", [["Remember that ", "", "your words become a card"], ["Call me ", "", "your name"]]]
  ];
  var HOW = [
    ["core", "Keeps the five apps together: the models, the memory, what they know and what may be changed on the phone.", ["The row under the header is your apps: the dot says what each does now, a tap opens it.", "Health shows only what needs you. What Core can repair it repairs by itself.", "Save & Exit keeps changes of the look; switches elsewhere work at once."]],
    ["chat", "Where you talk with the models on this phone.", ["The + beside the message adds a picture, a file, a prompt or the web.", "Under an answer, \"How this answer was made\" opens what it used and how long it took.", "Models shows each model with its size and speed. One big model at a time keeps the phone quick."]],
    ["parallel", "Where things are made: programs, repairs, pictures, and commands in Termux.", ["Coder writes, Fixer repairs, Media draws, Console runs commands.", "Everything is tried in a sandbox first. You see what passed and what did not.", "What was proven is kept, so the next time is faster."]],
    ["gaming", "Reads and tunes the phone: speed, heat, battery and each game.", ["Hardware and Battery show live readings.", "Tools has game profiles, Isolate (only your game runs) and the benchmark.", "A change goes back when the game ends."]],
    ["nullcloud", "Reads pages, PDFs and files, and keeps them on this phone.", ["Read a link gives a clean text without a model; a summary needs one.", "Studio writes a longer piece from several sources, with the sources listed.", "Library is everything you kept, also without internet."]]
  ];

  function data() { try { var d = W.MeridianData; return d && String(d.available()) === "1" ? d : null; } catch (e) { return null; } }
  function get(k) { var d = data(), v = ""; try { v = String((d ? d.get("aurora", k) : W.localStorage.getItem("meridian.guide." + k)) || ""); } catch (e) { v = ""; } return v === "null" ? "" : v; }
  function put(k, v) { var d = data(); try { if (d) d.put("aurora", k, v); else W.localStorage.setItem("meridian.guide." + k, v); } catch (e) { } }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function who() { var w = get("work"); return WHO.filter(function (x) { return x[0] === w; })[0] || null; }
  function goal(id) { return GOALS.filter(function (g) { return g.id === id; })[0] || null; }
  /* what an app's own guide offers: the ways that lead through it, and one that belongs to it although it is only a sentence */
  var ALSO = { gaming: ["slow"], chat: ["keep"] };
  function ownGoals() { return GOALS.filter(function (g) { return g.s.some(function (s) { return s[0] === APP; }) || (ALSO[APP] || []).indexOf(g.id) >= 0; }); }
  function goals() { var w = who(), first = w ? w[2] : []; return first.map(goal).concat(GOALS.filter(function (g) { return first.indexOf(g.id) < 0; })); }

  var tab = "start", el = null, bar = null, chosen = "", styled = false;
  var CSS = ".mgd{--g-a:var(--u-a,var(--mf-a,var(--th-accent,#4fd1ff)));--g-bg:var(--u-bg,var(--mf-bg,var(--th-bg,#04060b)));--g-fg:var(--u-fg,var(--th-text,#d6e2f2));--g-mut:var(--u-mut,var(--mf-mut,var(--th-muted,#8b97ad)));--g-line:var(--u-line2,var(--mf-line2,rgba(110,170,255,.28)));color:var(--g-fg);font:400 14px/1.45 system-ui,sans-serif}"
    + ".mgd-sheet{position:fixed;inset:0;z-index:2147482710;display:flex;flex-direction:column;background:var(--g-bg);padding:calc(10px + env(safe-area-inset-top,0px)) 16px calc(12px + env(safe-area-inset-bottom,0px));animation:mgd-in .22s cubic-bezier(.2,.8,.2,1)}@keyframes mgd-in{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}"
    + ".mgd button{font:inherit;color:inherit;text-align:left;background:none;border:0;padding:0;-webkit-tap-highlight-color:transparent}.mgd button:focus-visible{outline:2px solid var(--g-a);outline-offset:2px}"
    + ".mgd-top{display:flex;align-items:center;gap:8px;flex:none}.mgd-top h2{flex:1;margin:0;font-size:19px;font-weight:650}.mgd .mgd-x{width:44px;height:44px;text-align:center;font-size:20px;color:var(--g-mut)}"
    + ".mgd-tabs{display:flex;gap:4px;flex:none;margin:4px 0 12px;padding:3px;border-radius:12px;background:color-mix(in srgb,var(--g-a) 7%,transparent)}.mgd .mgd-tabs button{flex:1;min-height:38px;text-align:center;border-radius:9px;color:var(--g-mut);font-weight:550}.mgd .mgd-tabs button.on{color:var(--g-fg);background:color-mix(in srgb,var(--g-a) 20%,transparent)}"
    + ".mgd-body{flex:1;overflow-y:auto;min-height:0}.mgd h3{margin:14px 0 7px;font-size:15px;font-weight:600}.mgd h3:first-child{margin-top:0}.mgd p{margin:0 0 8px;color:var(--g-mut)}"
    + ".mgd-who{display:flex;flex-wrap:wrap;gap:7px}.mgd .mgd-who button{min-height:36px;padding:6px 12px;border:1px solid var(--g-line);border-radius:999px;font-size:13px}.mgd .mgd-who button.on{border-color:var(--g-a);background:color-mix(in srgb,var(--g-a) 18%,transparent)}"
    + ".mgd-goals{display:grid;grid-template-columns:1fr 1fr;gap:8px}.mgd .mgd-goals button{min-height:54px;padding:9px 12px;border:1px solid var(--g-line);border-radius:12px;font-weight:550;line-height:1.3}.mgd .mgd-goals button.first{border-color:color-mix(in srgb,var(--g-a) 65%,transparent);background:color-mix(in srgb,var(--g-a) 9%,transparent)}.mgd .mgd-goals button:active{transform:scale(.98)}"
    + ".mgd-line{display:flex;width:100%;gap:10px;align-items:center;min-height:46px;padding:7px 2px;border-top:1px solid color-mix(in srgb,var(--g-line) 55%,transparent)}.mgd .mgd-line{border-top:1px solid color-mix(in srgb,var(--g-line) 55%,transparent);padding:7px 2px}.mgd-line span{flex:1;min-width:0}.mgd-line b{display:block;font-weight:550}.mgd-line small{display:block;color:var(--g-mut);font-size:12.5px}.mgd-line em{font-style:normal;color:var(--g-a);font-size:18px}"
    + ".mgd-steps{list-style:none;margin:0;padding:0;counter-reset:s}.mgd-steps li{position:relative;padding:0 0 16px 40px;counter-increment:s}.mgd-steps li::before{content:counter(s);position:absolute;left:0;top:0;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;border:1.5px solid var(--g-a);font-weight:600;font-size:13px}.mgd-steps b{display:block;padding-top:2px;font-weight:600}.mgd-steps small{display:block;color:var(--g-mut);font-size:13.5px;margin-top:2px}"
    + ".mgd .mgd-go{display:block;width:100%;min-height:48px;border-radius:12px;text-align:center;font-weight:650;color:#03121a;background:var(--g-a)}.mgd .mgd-back{min-height:44px;color:var(--g-mut)}.mgd-app{padding:11px 0;border-top:1px solid color-mix(in srgb,var(--g-line) 55%,transparent)}.mgd-app:first-child{border-top:0;padding-top:0}.mgd-app ul{margin:6px 0 0;padding-left:18px;color:var(--g-mut)}.mgd-app li{margin:3px 0}"
    + ".mgd-bar{position:fixed;left:12px;right:12px;bottom:calc(78px + env(safe-area-inset-bottom,0px));z-index:2147480800;display:flex;align-items:center;gap:10px;padding:10px 6px 10px 14px;border-radius:14px;border:1px solid var(--g-a);background:color-mix(in srgb,var(--g-bg) 95%,transparent);box-shadow:0 12px 34px rgba(0,0,0,.5);animation:mgd-in .22s ease-out}.mgd-bar span{flex:1;min-width:0;font-size:13.5px}.mgd-bar small{display:block;color:var(--g-a);font-size:12px;font-weight:600}.mgd .mgd-next{min-height:40px;padding:0 14px;border-radius:10px;font-weight:600;background:color-mix(in srgb,var(--g-a) 22%,transparent)}"
    + "@media (prefers-reduced-motion:reduce){.mgd-sheet,.mgd-bar{animation:none}}";
  function style() { if (styled) return; styled = true; var s = D.createElement("style"); s.id = "meridian-guide-css"; s.textContent = CSS; (D.head || D.documentElement).appendChild(s); }

  function start() {
    var g = goal(chosen), w = who();
    if (g) return '<button type="button" class="mgd-back" data-g-goal="">‹ All goals</button><h3>' + esc(g.t) + '</h3><ol class="mgd-steps">' + g.s.map(function (s) {
      return "<li><b>" + esc(s[3] != null ? "Say it to Aurora" : NAME[s[0]] + (s[1] && s[1] !== NAME[s[0]] ? " › " + s[1] : "")) + "</b><small>" + esc(s[2]) + "</small></li>"; }).join("") + '</ol><button type="button" class="mgd-go" data-g-way="' + g.id + '">Take me there</button>';
    if (APP !== "core") return '<h3>What you can do here</h3><div class="mgd-goals">' + ownGoals().map(function (x) { return '<button type="button" data-g-goal="' + x.id + '">' + esc(x.t) + "</button>"; }).join("") + "</div>"
      + "<h3>How " + NAME[APP] + " works</h3>" + own(HOW.filter(function (h) { return h[0] === APP; })[0]) + '<button type="button" class="mgd-line" data-g-core="1"><span><b>All of Meridian</b><small>The whole guide, in Core</small></span><em>›</em></button>';
    var first = w ? w[2] : [];
    return '<h3>What do you want to get done?</h3><div class="mgd-goals">' + goals().map(function (x) { return '<button type="button" data-g-goal="' + x.id + '"' + (first.indexOf(x.id) >= 0 ? ' class="first"' : "") + ">" + esc(x.t) + "</button>"; }).join("") + "</div>"
      + '<h3>What are you?</h3><div class="mgd-who">' + WHO.filter(function (x, i) { return allWho || i < FIRST || x === w; }).map(function (x) { return '<button type="button" data-g-who="' + x[0] + '" aria-pressed="' + (w === x) + '"' + (w === x ? ' class="on"' : "") + ">" + esc(x[1]) + "</button>"; }).join("") + '<button type="button" data-g-more="1">' + (allWho ? "Fewer" : "More") + "</button></div>"
      + (w ? "<h3>Good first questions</h3>" + w[3].map(function (q) { return line(q, "", ""); }).join("") : "<p style=\"margin-top:8px\">It puts the right things first and gives you questions to start with. It stays on this phone.</p>");
  }
  function line(say, hr, what) { return '<button type="button" class="mgd-line" data-g-say="' + esc(say) + '"><span><b>' + esc(say.trim() + (/ $/.test(say) ? " …" : "")) + "</b>" + (what || hr ? "<small>" + esc([what, hr && hr.trim()].filter(Boolean).join(" · ")) + "</small>" : "") + "</span><em>›</em></button>"; }
  function say() { return "<p>Tap one to say it, or say it aloud. Croatian works where it stands below.</p>" + SAY.map(function (g) { return "<h3>" + esc(g[0]) + "</h3>" + g[1].map(function (x) { return line(x[0], x[1], x[2]); }).join(""); }).join(""); }
  function own(h) { return "<p>" + esc(h[1]) + "</p><ul style=\"margin:0 0 10px;padding-left:18px\">" + h[2].map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>"; }
  function how() {
    return HOW.slice().sort(function (a, b) { return (b[0] === APP) - (a[0] === APP); }).map(function (h) { return '<div class="mgd-app"><h3>' + NAME[h[0]] + (h[0] === APP ? " (you are here)" : "") + "</h3>" + esc(h[1]) + "<ul>" + h[2].map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul></div>"; }).join("");
  }
  function html() {
    if (APP !== "core") return '<div class="mgd-top"><h2>' + (tab === "say" ? "What Aurora understands" : NAME[APP]) + '</h2><button type="button" class="mgd-x" data-g-close="1" aria-label="Close">×</button></div><div class="mgd-body">' + (tab === "say" ? say() : start()) + "</div>";
    return '<div class="mgd-top"><h2>Guide</h2><button type="button" class="mgd-x" data-g-close="1" aria-label="Close">×</button></div><div class="mgd-tabs" role="tablist">'
      + [["start", "Start"], ["how", "How it works"], ["say", "Say it"]].map(function (t) { return '<button type="button" role="tab" data-g-tab="' + t[0] + '" aria-selected="' + (tab === t[0]) + '"' + (tab === t[0] ? ' class="on"' : "") + ">" + t[1] + "</button>"; }).join("")
      + '</div><div class="mgd-body">' + (tab === "say" ? say() : tab === "how" ? how() : start()) + "</div>";
  }
  function draw() { if (!el) return; var b = el.querySelector(".mgd-body"), y = b ? b.scrollTop : 0, same = el.__at === tab + chosen; el.innerHTML = html(); el.__at = tab + chosen; if (same) { b = el.querySelector(".mgd-body"); if (b) b.scrollTop = y; } }
  function open(t) {
    if (!D || !D.body) return false;
    style(); if (t && /^(start|how|say)$/.test(t)) tab = t; chosen = "";
    if (!el) { el = D.createElement("div"); el.className = "mgd mgd-sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Guide"); el.addEventListener("click", tap); D.body.appendChild(el); }
    draw(); return true;
  }
  function close() { if (el) { el.remove(); el = null; } }
  function aurora(text) {
    var A = W.MeridianAurora; if (!A || !A.enabled || !A.enabled()) { if (A) { A.open(); } return false; }
    /* a sentence with something still to say waits in her field */
    if (/ $/.test(text) && typeof A.share === "function") A.share(text); else { A.open(); A.hear(text); }
    return true;
  }
  function tap(ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("button") : null; if (!b) return;
    var at = function (n) { return b.getAttribute(n); };
    if (b.hasAttribute("data-g-close")) return close();
    if (b.hasAttribute("data-g-core")) { close(); try { W.MeridianApps.open(PKG.core, "guide"); } catch (e) { } return; }
    if (b.hasAttribute("data-g-tab")) { tab = at("data-g-tab"); chosen = ""; return draw(); }
    if (b.hasAttribute("data-g-more")) { allWho = !allWho; return draw(); }
    if (b.hasAttribute("data-g-who")) { var on = who(), id = at("data-g-who"), x = WHO.filter(function (w) { return w[0] === id; })[0]; put("work", on === x ? "" : id); put("worksAs", on === x ? "" : x[1]); return draw(); }
    if (b.hasAttribute("data-g-goal")) { chosen = at("data-g-goal"); return draw(); }
    if (b.hasAttribute("data-g-say")) { var t = at("data-g-say"); close(); aurora(t); return; }
    if (b.hasAttribute("data-g-way")) { var id = at("data-g-way"); close(); go(id, 0); }
  }

  /* ---------- the way: one step after the other, across the apps ---------- */
  function way() { try { var w = JSON.parse(get("way") || "null"); return w && goal(w.id) && Date.now() - w.at < 1800000 ? w : null; } catch (e) { return null; } }
  function endWay() { put("way", ""); if (bar) { bar.remove(); bar = null; } }
  function go(id, i) {
    var g = goal(id), s = g && g.s[i]; if (!s) return endWay();
    put("way", JSON.stringify({ id: id, i: i, at: Date.now() }));
    if (s[3] != null) { endWay(); aurora(s[3]); return; }
    if (s[0] !== APP) {
      var A = W.MeridianApps, said = "";
      try { said = A ? (A.installed(PKG[s[0]]) ? String(A.open(PKG[s[0]], "home")) : NAME[s[0]] + " is not on this phone.") : "Open Meridian " + NAME[s[0]] + "."; } catch (e) { said = "Open Meridian " + NAME[s[0]] + "."; }
      return show(g, i, said === "ok" ? "" : said);
    }
    var dk = null; try { dk = MeridianPage.need("shell.deck"); } catch (e) { dk = null; }
    if (s[1] && dk && dk.discover) { var hit = dk.discover().filter(function (x) { return x.label === s[1]; })[0] || dk.discover().filter(function (x) { return x.label.indexOf(s[1]) === 0; })[0]; if (hit) hit.run(); }
    show(g, i, "");
  }
  function show(g, i, instead) {
    style(); if (!bar) { bar = D.createElement("div"); bar.className = "mgd mgd-bar"; bar.setAttribute("role", "status"); D.body.appendChild(bar); }
    var last = i >= g.s.length - 1;
    bar.innerHTML = "<span><small>" + esc(g.t) + (g.s.length > 1 ? " · " + (i + 1) + " of " + g.s.length : "") + "</small>" + esc(instead || g.s[i][2]) + '</span><button type="button" class="mgd-next">' + (last ? "Got it" : "Next") + "</button>";
    bar.querySelector(".mgd-next").addEventListener("click", function () { if (last) endWay(); else go(g.id, i + 1); });
  }
  /* sent here by a way that began in another app */
  function resume() { var w = way(); if (w && goal(w.id).s[w.i] && goal(w.id).s[w.i][0] === APP && Date.now() - w.at < 60000) go(w.id, w.i); }
  if (D && D.addEventListener) {
    D.addEventListener("click", function (ev) { var b = ev.target && ev.target.closest ? ev.target.closest("[data-guide]") : null; if (!b) return; ev.preventDefault(); ev.stopPropagation(); open(b.getAttribute("data-guide") || "start"); }, true);
    D.addEventListener("visibilitychange", function () { if (!D.hidden && !bar) setTimeout(resume, 600); });
    if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", function () { setTimeout(resume, 1200); }); else setTimeout(resume, 1200);
  }
  W.MeridianGuide = { open: open, close: close, html: function (t) { tab = t || "start"; return html(); }, choose: function (id) { chosen = id; }, go: go, end: endWay, way: way, GOALS: GOALS, WHO: WHO, SAY: SAY, HOW: HOW };
})(window);
