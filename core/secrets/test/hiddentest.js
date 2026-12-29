/* The page's sanitizer on the family's list of hard cases (also run by Core's SecretCasesTest): what has to go goes, what may stay stays.
   node core/secrets/test/hiddentest.js */
"use strict";
globalThis.window = globalThis; globalThis.MeridianPage = { provide() {} };
require("../web/meridian-secrets.js");
const S = globalThis.MeridianSecrets, cases = require("../src/test/resources/secret-cases.json"); let bad = 0;
for (const c of cases) {
  const m = S.mask(c.text), n = S.scan(c.text).length, why = c.catch ? c.gone.filter((g) => m.includes(g)).map((g) => "still there: " + g).concat(n ? [] : ["scan says nothing"]) : m === c.text && !n ? [] : ["changed: " + m, JSON.stringify(S.scan(c.text))];
  if (why.length) { bad++; console.log("FAIL " + c.id + " " + c.what + " | " + why.join(" | ")); }
}
console.log(bad ? bad + " of " + cases.length + " failed" : "all passed (" + cases.length + ")"); process.exit(bad ? 1 : 0);
