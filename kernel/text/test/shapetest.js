/* The form an answer is asked for in (meridian-slots.js shape). node kernel/text/test/shapetest.js */
"use strict";
global.window = global; require("../web/meridian-slots.js");
const assert = require("assert"), S = MeridianSlots.shape;
const yes = { table: ["Compare iron and copper in a table", "Make a small table of three planets", "Give me a comparison table", "napravi tablicu s cijenama", "usporedi u tablici", "Vergleiche in einer Tabelle", "用表格比较", "сделай таблицу", "Haz una tabla", "porównaj w tabelce"],
  json: ["answer as JSON only", "return a json object"], list: ["give it as a list", "explain step by step", "kao popis", "in bullet points"] };
const none = ["What is a tablespoon?", "my tablet is slow", "create the users table name in SQL", "How do I list files", "why is the sky blue", "put the cup on the table", "tablica množenja je teška?", ""];
Object.keys(yes).forEach((k) => yes[k].forEach((q) => assert.strictEqual(S(q), k, q))); none.forEach((q) => assert.strictEqual(S(q), "", q));
console.log("ok   " + Object.values(yes).flat().length + " asked for a form, " + none.length + " did not");
