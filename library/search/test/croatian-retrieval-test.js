const fs = require("fs"), vm = require("vm"), path = require("path"), assert = require("assert");
const source = fs.readFileSync(path.join(__dirname, "../../../kernel/text/web/chat-kernel-text.js"), "utf8") + fs.readFileSync(path.join(__dirname, "..", "web", "chat-library-search.js"), "utf8");
const qa = [[
  "L-02.1", "Memorija sustavi",
  [["Kako računalo koristi memoriju?", "Računalo koristi memoriju za rad sustava."]]
]];
for (let i = 2; i <= 40; i++) {
  qa.push(["L-02." + i, "Unrelated topic " + i, [
    ["How does unrelated item " + i + " work?", "It uses a separate unrelated mechanism."]
  ]]);
}
const win = {
  ONE_TREE: { branches: [{ n: 1, subs: [{ cards: ["L-01", "L-02"] }] }] },
  SKILL_CARDS: {
    "L-01": {
      title: "Računalo memorija sustavi",
      body: "Računalo koristi memoriju u sustavima; performanse ovise o memoriji."
    },
    "L-02": { title: "General overview", body: "A general knowledge card." }
  },
  KT_QA: { "L-02": qa }
};
const context = {
  window: win, X: { skills: {} }, console, Set, String, Object, Array, Math, RegExp, Date, Promise
};
vm.runInNewContext(source + "\n" + [
  "globalThis.__toks = toks;",
  "globalThis.__pickTreeQA = pickTreeQA;"
].join("\n"), context);

const accented = Array.from(context.__toks("računalo čćžšđ još"));
const plain = Array.from(context.__toks("racunalo cczsd jos"));
assert.deepStrictEqual(accented, plain, "Croatian diacritics fold to stable searchable tokens");
const accentedQA = Array.from(context.__pickTreeQA("kako računalo koristi memoriju", 2, [], ""), x => x.sid);
const plainQA = Array.from(context.__pickTreeQA("kako racunalo koristi memoriju", 2, [], ""), x => x.sid);
assert.deepStrictEqual(accentedQA, ["L-02.1"], "accented Croatian query retrieves the matching Knowledge Tree answer");
assert.deepStrictEqual(plainQA, accentedQA, "accented and unaccented Knowledge Tree QA queries retrieve the same answers");
console.log("Croatian words and Knowledge Tree retrieval checks passed");
