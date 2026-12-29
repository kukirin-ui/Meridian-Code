/* Tweaks › llama.cpp › Phones (phone-settings.js) in Chat's real page: the data, whose settings may be taken over, and that Undo gives
   back exactly what was there.   node engine/build-manager/test/phonestest.js */
"use strict";
const K = require("../../../tools/check/testkit.js"), a = K.app("chat"); let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 500) : "")); if (!c) fails++; };
const J = (code) => JSON.parse(a.run("JSON.stringify(" + code + ")") || "null"), D = J("PHONE_SETTINGS");
ok(D.list.length > 100 && D.chips.length > 20, D.list.length + " measurements on " + D.chips.length + " chips");
ok(D.list.every((r) => /^https:\/\//.test(r.link) && r.write > 0 && r.by && r.model && D.chips.some((c) => c.id === r.chip)), "each with its author, its model, its page and a speed");
ok(D.list.filter((r) => r.apply).every((r) => r.engine === "llama.cpp" && r.run && (r.run.backend === "cpu" || r.run.backend === "gpu") && Object.keys(r.run).length > 1), "only whole llama.cpp settings can be taken over");
ok(!/radv|turnip|\broot(?:ed)? (?:is )?(?:needed|required)/i.test(JSON.stringify(D.list.filter((r) => r.apply)).replace(/no root|not radv/gi, "")), "none of them needs another driver or root");
ok(J("MeridianPhones.chipOf('s5e9965 | Samsung Xclipse 960')")[0].id === "exynos2600" && J("MeridianPhones.chipOf('SM8650 qcom pineapple | Adreno')")[0].id === "snapdragon8gen3" && !J("MeridianPhones.chipOf(' | ')").length && !J("MeridianPhones.chipOf('mt9999')").length, "a phone is known by its chip's own name, an unknown one is not guessed");
ok(J("MeridianPhones.find('s26')").length && J("MeridianPhones.find('tensor g3')").every((r) => r.chip === "tensorg3") && !J("MeridianPhones.find('nokia 3310')").length, "a phone or a chip is found by its name");
a.run("window.MeridianPlatform = { props: function () { return { 'ro.soc.model': 's5e9965' }; }, features: function () { return ''; } }; X.mesh.models = [{ id: 'm1', name: 'Test', tune: { threads: '2', ctx: '8192', fa: 'on' } }]; var M1 = X.mesh.models[0]; MeridianPhones.state.chip = ''; MeridianPhones.state.q = '';");
let h = a.run("MeridianPhones.page(M1)"); ok(/This phone: Exynos 2600/.test(h) && (h.match(/ph-m/g) || []).length <= 4, "this phone's chip comes first, four at a time", h.slice(0, 300));
const mine = J("PHONE_SETTINGS.list.filter(function (r) { return r.chip === 'exynos2600' && r.apply; })")[0], other = D.list.filter((r) => r.apply && r.chip !== "exynos2600")[0];
ok(mine && J("MeridianPhones.plan(" + JSON.stringify(mine) + ", M1)").may, "a measurement on this chip may be applied", J("MeridianPhones.plan(" + JSON.stringify(mine) + ", M1)"));
const no = J("MeridianPhones.plan(" + JSON.stringify(other) + ", M1)"); ok(!no.may && /another chip/.test(no.why), "one on another chip may not, and it says why", no);
ok(/No model/.test(J("MeridianPhones.plan(" + JSON.stringify(mine) + ", null)").why), "without a model nothing can be applied");
ok(a.run("MeridianPhones.apply(0, M1)") === true && J("M1.tune").ctx === "8192" && J("M1.tune").threads !== "2", "Apply changes what the author set and leaves the rest", J("M1.tune"));
ok(/data-phundo/.test(a.run("MeridianPhones.page(M1)")), "and offers Undo"); a.run("MeridianPhones.undo()");
ok(JSON.stringify(J("M1.tune")) === JSON.stringify({ threads: "2", ctx: "8192", fa: "on" }), "Undo gives back exactly what was there", J("M1.tune"));
a.run("window.MeridianPlatform = { props: function () { return { 'ro.soc.model': 'mt0000' }; }, features: function () { return ''; } };"); ok(/Nobody has published settings for this chip yet/.test(a.run("MeridianPhones.page(M1)")) && /data-phtune/.test(a.run("MeridianPhones.page(M1)")), "an unknown chip: said, and Auto-tweak offered");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
