const fs = require("fs"), vm = require("vm"), path = require("path"), assert = require("assert");
const source = fs.readFileSync(path.join(__dirname, "..", "web", "chat-library-search.js"), "utf8");
const win = {
  ONE_TREE: { branches: [{ n: 1, subs: [{ cards: ["L-01"] }] }] },
  SKILL_CARDS: {
    "L-01": {
      title: "Računalo memorija sustavi",
      body: "Računalo koristi memoriju u sustavima; performanse ovise o memoriji."
    }
  },
  KT_QA: {
    "L-01": [["L-01.1", "Memorija sustavi", [
      ["Kako računalo koristi memoriju?", "Računalo koristi memoriju za rad sustava."]
    ]]]
  }
};
const context = {
  window: win, X: { skills: {} }, console, Set, String, Object, Array, Math, RegExp, Date, Promise
};
vm.runInNewContext(source + "\n" + [
  "globalThis.__toks = toks;",
  "globalThis.__pickSkills = pickSkills;",
  "globalThis.__pickTreeQA = pickTreeQA;",
  "globalThis.__pickRecipes = pickRecipes;",
  "globalThis.__library = LIB;"
].join("\n"), context);

const accented = Array.from(context.__toks("računalo čćžšđ još"));
const plain = Array.from(context.__toks("racunalo cczsd jos"));
assert.deepStrictEqual(accented, plain, "Croatian diacritics fold to stable searchable tokens");
assert.deepStrictEqual(Array.from(context.__pickSkills("računalo memorija sustavi", 2)), ["L-01"],
  "accented Croatian skill query retrieves its matching card");
assert.deepStrictEqual(Array.from(context.__pickSkills("racunalo memorija sustavi", 2)), ["L-01"],
  "unaccented Croatian skill query retrieves the same card");
assert.deepStrictEqual(Array.from(context.__pickTreeQA("kako računalo koristi memoriju", 2, [], "")), Array.from(context.__pickTreeQA("kako racunalo koristi memoriju", 2, [], "")),
  "accented and unaccented Knowledge Tree QA queries retrieve the same answers");

context.__library.items.push({
  id: "R-01", title: "Računalo memorija", keywords: ["sustavi"], body: "Računalo koristi memoriju."
});
assert.deepStrictEqual(Array.from(context.__pickRecipes("računalo memorija sustavi", 2), x => x.id), ["R-01"],
  "accented Croatian recipe query retrieves its matching recipe");
assert.deepStrictEqual(Array.from(context.__pickRecipes("racunalo memorija sustavi", 2), x => x.id), ["R-01"],
  "unaccented Croatian recipe query retrieves the same recipe");
console.log("Croatian skill, Knowledge Tree QA and recipe retrieval checks passed");
