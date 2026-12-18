const fs = require("fs"), vm = require("vm"), assert = require("assert");
const win = {
  ONE_TREE: { branches: [{ n: 1, subs: [{ cards: ["L-01"] }] }] },
  SKILL_CARDS: {
    "L-01": {
      title: "Računalo memorija sustavi",
      body: "Računalo memorija sustavi performanse; računalo koristi memoriju u sustavima."
    }
  },
  KT_QA: {}
};
const context = { window: win, X: { skills: {} }, console, Set, String, Object, Array, Math, RegExp, Date, Promise };
const source = fs.readFileSync(require("path").join(__dirname, "..", "web", "chat-library-search.js"), "utf8");
vm.runInNewContext(source + "\\nglobalThis.__toks = toks; globalThis.__pickSkills = pickSkills;", context);

const accented = Array.from(context.__toks("računalo čćžšđ"));
const plain = Array.from(context.__toks("racunalo cczsdj"));
assert.deepStrictEqual(accented, ["racunalo", "cczsdj"], "Croatian diacritics fold to stable searchable tokens");
assert.deepStrictEqual(accented, plain, "accented and unaccented Croatian queries share tokens");

const accentedHits = Array.from(context.__pickSkills("računalo memorija sustavi", 2));
const plainHits = Array.from(context.__pickSkills("racunalo memorija sustavi", 2));
assert.deepStrictEqual(accentedHits, ["L-01"], "accented Croatian query retrieves the matching skill card");
assert.deepStrictEqual(accentedHits, plainHits, "accented and unaccented queries retrieve the same skill cards");
console.log("Croatian skill retrieval checks passed");
