/* meridian-reader.js on the kinds of page that went wrong before (from 53 awkward pages, December 2026): each short, each its own trap.
   node fetch/fetch-page/test/readertest.js */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), dom = require("../../../tools/check/minidom.js");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
const win = { DOMParser: dom.DOMParser }; win.window = win; vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../web/meridian-reader.js"), "utf8"), win);
const read = (h, u) => win.MeridianReader.read(h, u || "https://a.example/x");
const P = "The phone reads this sentence and keeps it, because it is long enough to be prose and stands in the text itself. ", p = (n) => "<p>" + P.repeat(n || 1) + "</p>";
let r = read('<title>Copper</title><header><a href="/">Home</a></header><nav><a>Menu</a></nav><div class="cookie-banner">We use cookies</div><main><h1>Copper</h1>' + p(2) + '<ul><li>one<ul><li>under one</li></ul></li><li>two</li></ul>' + p(2) + '</main><aside>Adverts</aside><footer>Imprint</footer><script>x("<p>no</p>")</script>');
ok(r.title === "Copper" && /^#+ Copper\n/.test(r.text) && !/Menu|cookies|Adverts|Imprint|no<|Home/.test(r.text), "the text without menus, banners, adverts and scripts", r.text);
ok(/- one\n  - under one\n- two/.test(r.text), "a list in a list keeps its steps", r.text);
r = read("<title>Codes</title><main><h1>Codes</h1>" + p() + "<table><tr><th>Code</th><th>Meaning</th></tr><tr><td>404</td><td>Not found</td></tr><tr><td>503</td><td>Busy</td></tr></table></main>");
ok(/Code \| Meaning/.test(r.text) && /404 \| Not found/.test(r.text) && /503 \| Busy/.test(r.text), "a table row by row, each value beside its name", r.text);
r = read("<title>Run</title><main><h1>Run</h1>" + p() + "<pre>if x &lt; 1:\n    stop()\n</pre>" + p() + "</main>");
ok(r.text.includes("```\nif x < 1:\n    stop()\n```"), "code keeps its lines and its spaces", r.text);
r = read('<title>Rashomon - Library</title><div class="metadata"><h1 class="title">Rashomon</h1><h2>A writer</h2></div><div class="main_text">' + (P + "<br>").repeat(8) + "</div>");
ok(/Rashomon/.test(r.text.slice(0, 40)) && /A writer/.test(r.text), "the title beside the text is not lost", r.text.slice(0, 120));
r = read('<title>Linux</title><main><p>17 September 1991 <span class="noprint">(35 years ago)</span></p><div class="interlanguage-link-list lang-list"><ul><li><a>Deutsch</a></li></ul></div>' + p(3) + "</main>");
ok(/35 years ago/.test(r.text) && !/Deutsch/.test(r.text), "words not meant for print stay, the list of languages goes", r.text.slice(0, 160));
r = read('<body class="sidebar-layout"><div class="sidebar-layout"><h1>All in one</h1>' + p(3) + "</div>"); ok(/keeps it/.test(r.text), "a page that calls itself a sidebar is still read", r.text.slice(0, 100));
r = read("<title>Guide</title><main><div>" + p(1) + "</div><div>" + p(9) + "</div></main>"); ok(r.text.split("The phone reads").length === 11, "a short introduction before the long part is kept", r.text.length);
r = read("<title>App</title><div id=app></div><script>build()</script>"); ok(r.text === "" && r.quality === 0, "a page built by scripts has no text, and none is made up", r);
r = read('<title>Soup</title><script type="application/ld+json">{"@type":"Recipe","name":"Soup","recipeIngredient":["2 carrots"],"recipeInstructions":[{"text":"Cook."}],"totalTime":"PT1H10M"}</script><main>' + p(2) + "</main>");
ok(/2 carrots/.test(r.text) && /1\. Cook\./.test(r.text) && /totalTime: 1 ?h/.test(r.text), "a recipe's own data comes first", r.text.slice(0, 200));
ok(read("").text === "" && read("just words").text === "just words", "nothing, and words without any tag");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
