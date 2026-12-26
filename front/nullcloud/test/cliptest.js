/* Opening NullCloud never reads what was copied: it asks Android only whether a link was copied (NC.clipLink), and reads it when
   the owner taps a button under it (S26, 26 December: "NullCloud pasted from your clipboard" at every opening).
   node front/nullcloud/test/cliptest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 400) : "")); if (!c) fails++; };
let reads = 0, copied = "https://example.org/a b", at = "77";
const NC = new Proxy({ clip: () => { reads++; return copied; }, clipLink: () => at }, { get: (o, k) => k in o ? o[k] : () => "" });
const a = K.app("nullcloud", { window: { NC } }), J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")"));
ok(reads === 0, "a cold start reads nothing");
a.run("onShow()");
ok(reads === 0 && J("state.clip") === "77", "opened with a copied link: it is offered, and nothing was read", [reads, J("state.clip")]);
ok(J("takeClip()") === "https://example.org/a" && reads === 1, "a tap reads it, once");
a.run("onShow()"); ok(J("state.clip") === "" && reads === 1, "the same copy is not offered again");
at = "78"; copied = "my password"; a.run("onShow()"); ok(J("state.clip") === "78" && J("takeClip()") === "" && J("state.clip") === "", "a copy without a link is not used");
at = ""; a.run("onShow()"); ok(J("state.clip") === "" && reads === 2, "no link copied: no offer, no read");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
