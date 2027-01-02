/* CORE_CLAUDE  core-claude.js: Core's Claude category. Claude is the agent Meridian is built with, and over Online access
   it can also use the phone. Three pages, nothing on them made up:
     - Connection: is Claude in now, and for how long may it use the apps (Core's online.status)
     - What it did: every step of the last visit with its time and how it ended (online.trip; what was typed is not kept)
     - Found: faults of Meridian that Claude saw on the phone, and the version that repaired each
     CoreClaude.link(s, draft) / did(t, all) / found(open) -> html     s = online.status, t = online.trip
     CoreClaude.isClaude(name)                                  by the name the agent signed in with */
(function (W) {
  "use strict";
  if (W.CoreClaude) return;
  /* version, what the owner saw, what it was. "" = still open. A line gets its version in the same change that repairs it. */
  var FOUND = [
    ["4.2.16", "One broken line stopped the search index for ever", "A part left by a cut-off build could not be continued, and every later build stopped at it. It is now begun anew."],
    ["4.2.16", "A picture could show a notification of another app", "A notification that slides in does not take the focus. Core now looks for it before and after each picture."],
    ["4.2.16", "The graphics chip showed 0 % while it worked", "Its sensor does not answer on every phone. The load is unknown until the sensor reads above 0."],
    ["4.2.15", "A large model still read a minute before its first answer", "It was taken for a small one when its owner had chosen the processor by hand. It gets the short list of tools now, and reads its rules when Chat opens."],
    ["4.2.15", "One sum took four calls of the calculator", "The whole sum goes into one call, and a division says its remainder."],
    ["4.2.14", "A large model multiplied wrongly", "It got a calculator only after a hidden test. Models made for tools have it at once, and the sums in every answer are worked out again."],
    ["4.2.14", "A short question took half a minute before the first word", "Notes about Meridian and an old talk with Aurora went along with a question about the sky. Only what belongs to the question goes now."],
    ["4.2.14", "A question waited behind a hidden test", "After its first answer a model was given three test questions. Yours goes first now, and the test ends."],
    ["4.2.13", "The ring slid in again and again", "Each redraw of the page behind it played its opening once more. It plays when the ring is opened, and only then."],
    ["4.2.12", "The speed test measured the 35B on the graphics chip", "It used the package's llama-bench. A large mixture is now measured as port 8080 runs it, with its own engine."],
    ["4.2.12", "A model just added got every layer on the graphics chip", "Its file had not been read yet. A large mixture is now known by its name until then."],
    ["4.2.12", "The live window blinked every second", "It was built anew each time. Only what changed is written now."],
    ["4.2.12", "Speed tests could stay on the saving cores", "The script could not count the cores, so the tests without chosen cores kept the few they were started on."],
    ["4.2.11", "MiniCPM5 15B wrote one word for ever", "Without thinking it fails on some questions, on every engine we tried. It always thinks now."],
    ["4.2.11", "Qwen3.6 35B still lay partly in swap", "A file far larger than the memory gets less room for its experts."],
    ["4.2.10", "Port 8085 could not find its model", "The catalog saved the reranker under a name in small letters and the port asked for another."],
    ["4.2.10", "The arrow beside the apps only went one way", "A second tap takes back to the page where one was."],
    ["4.2.10", "Online access did not wait for its name", "The name service's \"nobody knows it\" was read as an answer. A second tunnel was opened, and the wait began again."],
    ["4.2.10", "Aurora knew no release after 3.0.18", "Her history was kept by hand. It is now written from each version's own notes, and a check fails when one is missing."],
    ["4.2.10", "The notice of finished work lay on a page's title", "It stands over the lowest row now."],
    ["4.2.10", "Health showed a server's raw answer", "An answer without an error is no fault and is no longer listed. One with an error says it in its own words."],
    ["4.2.10", "A model that failed the tool check once had no tools for ever", "It is asked again after a day, and has more room to answer."],
    ["4.2.9", "Setup said it had stopped although all was installed", "Its last note could not be written: a name was missing in one line. Now it is there, and a test runs that step."],
    ["4.2.9", "Qwen 35B hardly wrote", "Android put 4.7 GB of our memory for experts in swap. The engine now sees that and takes less."],
    ["4.2.9", "Online access gave an address nobody could reach yet", "Cloudflare writes new names down late since mid December. Core waits for the name with the same tunnel and says so."],
    ["4.2.9", "The first job after a model slept failed", "Core started the model, waited for it, and then still held it for broken for a minute. The Coder and Code on request gave up there."],
    ["4.2.9", "A run's words flickered every second", "They were written anew although nothing had changed."],
    ["4.2.9", "Names in a run's molecule blinked", "Which names had room was decided anew in every frame. A name that stands now stays, and the same step is one ball with its number."],
    ["4.2.9", "Lights ran along every line at once", "The light now goes round the window only. Lines that part things have a still one."],
    ["4.2.9", "The steps sheet could not be pulled down", "It had a handle and no pull. All sheets from below close that way now, and it uses the whole height."],
    ["4.2.9", "Offered models counted as missing", "Setup spoke of two missing parts that it only offers."],
    ["4.2.9", "The work pill covered Core's tabs again", "It counted in the page's own measure, which Core draws smaller. Now it looks where it really stands."],
    ["4.2.9", "Comparing the models said nothing for a quarter of an hour", "It asked small models too. Now it asks the large mixtures and shows each speed as it comes."],
    ["4.2.8", "Monitor's charts never stood together", "They were drawn below each other, screen after screen. Now all stand in one window with one time control."],
    ["4.2.8", "What a button does was written nowhere", "Hold it: Core says it in a sentence at the foot of the page, and nothing is pressed."],
    ["4.2.8", "Setup had the same button on every line", "One Run setup stands at the top, with what is missing. What is in place takes one line."],
    ["4.2.8", "Main did not say what goes on", "It listed the phone's parts. Now four tiles say what needs you, which model runs, the heat and the free memory."],
    ["4.2.8", "gpt-oss was told not to think at all", "It knows only low, medium and high, so for short work it is asked for low."],
    ["4.2.8", "An update was checked, then read once more", "In between, the file could be exchanged. Core installs from its own copy now, checked again."],
    ["4.2.7", "Your questions went past MiniCPM to the small model", "Chat only knew the models it had started itself. Now it reads what really runs on each port and asks that."],
    ["4.2.7", "Asked for a table, Qwen wrote sentences", "It did so with its chat adapter and Chat's rules together. Each alone gives a table, so for a table, a list or JSON it now answers without the adapter."],
    ["4.2.7", "Chat refused Qwen 35B, which was on the phone", "Its page for large models had limits of its own: files over 20 GB only with 60 GB of free storage. The one Fit decides now."],
    ["4.2.7", "One switch copied a whole large model into memory", "\"Hold the experts in memory\" turned off what our engine keeps in memory by itself. The switch is gone and taken back where it was on."],
    ["4.2.7", "Anything in Termux could change Meridian's own files", "Core keeps their seal now, looks every day, and Setup puts back what something else changed."],
    ["4.2.7", "The fast cores waited for one another", "Threads wandered from core to core. Each has its own now: 14 tokens a second instead of 12 with MiniCPM."],
    ["4.2.7", "Core said \"Not set: exit 0\" although it was done", "It read the line Termux adds at the end instead of the job's own last words, in eight places."],
    ["4.2.7", "Chat could stop a model at 85 °C of the processor", "It had a heat guard of its own beside Core's. Gaming saved a limit that nobody read. Now there is one, in Core."],
    ["4.2.7", "An agent's calls failed about every second time", "They never reached the phone. The tunnel now tries ten calls before it gives the address, and takes the other protocol when two fail. Still to be seen on the phone."],
    ["4.2.7", "The question to allow a command was easy to miss", "It showed for a few seconds. Now it comes again until you answer it."],
    ["4.2.7", "Lines of the Framework page lay on one another", "Rows were pressed into the height of the screen. Now the page scrolls."],
    ["4.2.6", "A restart took your heat choice away, and the page did not say so", "Android forgets it when the phone restarts. Core now puts your profile back as soon as it is connected, and writes it down."],
    ["4.2.6", "The driver switches for all ports reached no port", "Tweaks wrote them down and no start read them. Now every port does, and a port's own switches win."],
    ["4.2.6", "A large mixture of experts could close every app", "llama.cpp copied the whole model into memory, 8.5 GB at once. A mapped one is now never copied."],
    ["4.2.6", "Each token read 1.8 GB from the phone's storage", "Android read megabytes around every missing expert. Now exactly the chosen ones are read, about 0.1 GB."],
    ["4.2.6", "Setup called engines out of date although all matched", "It asked the list of the last whole setup. An engine that came later is now judged by its own record."],
    ["4.2.6", "The Career Library was found by nobody", "Its own way to the models was never fed. Its cards now lie with all the others, where every app looks."],
    ["4.2.6", "Compilers' words were read wrong", "Of 124 places and names in a hundred real errors 30 were missed, whole tools like Gradle and npm among them. Now all are read."],
    ["4.2.5", "Health called a port dead that ran and answered", "Three late answers while the phone was busy, and Core never looked again. Now a minute of silence counts, and a port that answers is no longer on the list."],
    ["4.2.5", "Every start of a model prepared the graphics chip anew", "4 to 5 seconds each time, on every phone: llama.cpp gave the driver no place to keep its work. Now it is kept on the phone."],
    ["4.2.5", "Models were refused although they fit", "2.3 GB that the graphics driver holds and gives back at once were not counted as free."],
    ["4.2.5", "Aurora did not know your name in Core", "Core's page kept a copy of its own and had no way to a model. It now shares both with the other apps."],
    ["4.2.5", "The Coder, the Fixer and Media stopped when you left", "Only the Auto feed asked Core to keep its app awake. Now every long work does."],
    ["4.2.5", "Memory was 35 % and 71 % on one screen", "One counted virtual RAM. Now the real RAM is the number, and virtual RAM has its own line."],
    ["4.2.4", "There was no search by meaning, and Setup could not end", "What Core hands Termux lacked the Knowledge Tree since 18 December, so the index was never made and Setup began again each time."],
    ["4.2.4", "The cards' vectors took a phone over an hour", "32 at once also ran into their time limit. Now they come with Core, and a phone makes only those of new cards."],
    ["4.2.4", "Engines that are there were called out of date", "Setup wrote them down only at its very end. Now it does so when each one is installed."],
    ["4.2.4", "Setup waited for Wi-Fi with nothing to download", "It asks about the internet only when something of it comes from there, and Health says so."],
    ["4.2.4", "Termux kept the cards of an older Core", "Core now tells by the archive's checksum whether Termux has this one's."],
    ["4.2.3", "A model in use was called unused", "MiniCPM on 8080 stood as \"not used by a port\" with Remove beside it: the folder has two names."],
    ["4.2.3", "An agent's own commands counted as faults", "Health listed them as errors. Now only Meridian's own faults are there."],
    ["4.2.3", "Chat blinked while a port's window was open", "Each reading drew the window again, also when nothing had changed."],
    ["4.2.3", "\"Draw a diagram of how…\" was only answered", "It was taken for a question. Now it is drawn."],
    ["4.2.3", "Buttons too low for a finger", "Core's tabs were 16 px high at 70%. The Eye found it."],
    ["4.2.3", "Health showed one fault as several cards", "One engine or one missing model is one card, and the number above counts them all."],
    ["4.2.3", "Old values in EZ Mode", "The header follows the live reading, and storage is read without the helper too."],
    ["4.2.3", "The school did not say what it skipped", "It names the languages this phone has no tools for."],
    ["4.2.3", "Media's cube was small and dark", "The light turned with it. Now it stands still and the cube fills the picture."],
    ["4.2.3", "The work pill covered Core's tabs", "It stands where no button is under it."],
    ["4.2.2", "No model started", "The file's facts reached Core without their beginning, so every model was refused."],
    ["4.2.2", "Setup did nothing on mobile data", "Its question was missing from Core's list of allowed questions."],
    ["4.2.2", "The microphone stayed on", "One tap kept listening. Now a tap is one sentence."],
    ["4.2.2", "\"Memory critical\" with 61% free", "Core showed its own memory as if it were the phone's."],
    ["4.2.2", "Aurora covered the page", "She waits for What's new, and shrinks while you work."],
    ["", "Gaming shows the GPU at 0%", "A GPU sensor that always reads 0 was taken as the reading. Only a sensor that reads above 0 is taken now; when every one reads 0, Gaming shows it as unknown. To be checked on the phone."],
    ["", "Other apps' notifications show in pictures", "A heads-up notification lies over the app without taking the focus. A picture for an agent is now refused while the shade's window is on screen, or when the windows cannot be read. To be checked on the phone."],
    ["", "Setup and the theme page are long", "They need about three screens at 85%."],
    ["", "Search by meaning did not finish its index", "32 of 3,544 cards on 29 December. The build now adds each batch to its partial file instead of rewriting all of it, goes on from it even when the caller did not say resume, and writes the time of every batch to its log. Why it stopped is not known yet: to be looked at on the phone."]
  ];
  var WORDS = { phone_look: "Looked at the screen", phone_touch: "Touched the screen", phone_record: "Filmed the screen", phone_status: "Read the phone's state", phone_action: "Did a phone action", app_open: "Opened an app", app_stop: "Stopped an app", app_log: "Read an app's log",
    app_list: "Listed the apps", app_install: "Installed an app", app_remove: "Removed an app", run_command: "Ran a command", run_code: "Ran a program", self_test: "Ran Self-Test", system_health: "Read Health", switches: "Used the switches", back_to_chat: "Brought you back to the chat", tell_owner: "Wrote to you",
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

  /* the newest words of an agent (tell_owner), with the same answers as in its small window */
  function letter(m, draft) {
    if (!m) return "";
    var who = String(m.client || "An agent"), h = '<p class="u-duo">' + esc(m.text) + "</p>";
    if (m.over) h += note(m.answer ? "You answered: " + m.answer : "Closed without an answer.");
    else if (m.question) h += '<input class="u-say" data-tell-text="1" type="text" maxlength="2000" autocomplete="off" aria-label="Your answer" placeholder="Your answer" value="' + esc(draft || "") + '">'
      + acts((m.offers || []).map(function (o) { return btn('data-tell="' + esc(m.id) + '" data-tell-say="' + esc(o) + '"', o); }).join("") + btn('data-tell="' + esc(m.id) + '"', "Send", true));
    return box(who + (m.question && !m.over ? " asks you" : " wrote"), h, when(m.at));
  }
  function link(s, draft) {
    if (!s) return box("Claude", kv([["Connection", "Asking Core…"]]));
    var mine = s.on ? (s.agents || []).filter(function (a) { return isClaude(a.name); }) : [], h;
    if (mine.length) h = mine.map(function (a) {
      return kv([["Connection", "Claude is in"], ["May use the apps", a.hands ? "for " + a.hands + " min more" : "only after your Allow"], ["Calls so far", String(a.calls)], ["Answers go to", a.host]])
        + acts(btn('data-go="claudedid"', "What it did", true) + btn('data-online-revoke="' + esc(a.grant) + '"', "Send out"));
    }).join("");
    else h = kv([["Connection", s.on ? "Online access is on, Claude is not in" : "Claude is not connected"]])
      + note(s.on ? "Add the address from Online access as a custom connector in Claude, then allow the number it shows." : "Switch on Online access and give Claude the address. It is new each time.")
      + acts(btn('data-go="online"', "Open Online access", true));
    if (s.question || (s.waiting || []).length) h += note("Something waits for your answer.") + acts(btn('data-go="online"', "See the question", true));
    return letter(s.letter, draft) + box("Claude", h, mine.length ? "connected" : "")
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

  /* one release at a time: the newest first, what is still open beside it */
  function found(which) {
    var vers = [], left = FOUND.filter(function (f) { return !f[0]; }), l;
    FOUND.forEach(function (f) { if (f[0] && vers.indexOf(f[0]) < 0) vers.push(f[0]); });
    if (!which) which = vers[0];
    l = which === "open" ? left : FOUND.filter(function (f) { return f[0] === which; });
    var tab = function (id, text) { return btn('data-claude-open="' + esc(id) + '" aria-pressed="' + (id === which) + '"', text, id === which); };
    return box("Found on the phone", '<div class="tw-acts">' + vers.map(function (v) { return tab(v, v); }).join("") + (left.length ? tab("open", "Still open " + left.length) : "") + "</div>"
      + '<ul class="u-steps">' + l.map(function (f) { return row(f[0] ? true : null, f[1], "", f[2]); }).join("") + "</ul>", FOUND.length - left.length + " repaired");
  }
  W.CoreClaude = { word: function (t) { return WORDS[t] || String(t).replace(/_/g, " "); }, link: link, letter: letter, did: did, found: found, isClaude: isClaude, FOUND: FOUND };
})(typeof window === "undefined" ? globalThis : window);
