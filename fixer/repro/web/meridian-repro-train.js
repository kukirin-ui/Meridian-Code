/* MERIDIAN_REPRO_TRAIN  meridian-repro-train.js: Repro Lab's training adapter (3.0.1.4). Dataset preparation only.

   What it does: turns the problems Repro Lab has proven (a recorded failure, a repair, then 3 Sandbox passes and 1 Termux
   pass, protocol repro-proof/1) into JSONL, one record per line, schema "meridian.repro.training.v1"
   (docs/schemas/meridian.repro.training.v1.schema.json; SCHEMA below is the same document, labtest checks they match).

   What it does not do: train anything, start a training run, keep knowledge or trust of its own. The evidence is Repro's
   (MeridianRepro.evidenceOf), the trust is Core's (the trust Core answered to the proof outcome, kept on the problem as
   proven.core.trust; a Sandbox proof is OBSERVED in Core and this file never raises it), the secrets rules are the family's
   one sanitizer (MeridianSecrets). The file is written by MeridianRepro.writeTraining, which runs the same mask in Termux and
   refuses a file the mask would still change.

   A record is exported only when it is eligible and complete:
     eligible    expected to fail; proven with repro-proof/1 (exactly 3 Sandbox and 1 Termux runs, all resolved passes,
                 exit 0); not failing again since (a regression drops the proof in Repro); Core answered the proof with a
                 trust (OBSERVED, or VERIFIED only when Core itself says so)
     complete    the failure (signature, a non-zero exit code, its output and error line, the environment it failed in);
                 the commands and the files (each file's SHA-256 must still be the captured one unless the case was
                 minimized); a repair (a linked recipe that still exists, or an environment that changed, with both sides
                 recorded) with a description and a unified diff; the times
   Anything else is rejected with its reason, never filled in. Every string is masked before validation and serialization,
   the serialized line is scanned again, and a record that still holds a secret is rejected.
   Dedup: record_id is the SHA-256 of the card id, the failure signature and the repair (kind, reference, diff), so the
   same proven repair exports once, however often it was re-proven; one export writes each record_id once. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("repro.train", function () { return window.MeridianReproTrain; });
(function (W) {
  "use strict";
  if (W.MeridianReproTrain) return;
  var SCHEMA_ID = "meridian.repro.training.v1", EXPORTER = "meridian-repro-train/1";
  var FILE_TEXT_MAX = 12000, FILES_MAX = 50;
  var LANGS = { py: "python", js: "javascript", mjs: "javascript", sh: "bash", c: "c", cc: "cpp", cpp: "cpp", rs: "rust", go: "go", lua: "lua", rb: "ruby" };

  /* the schema, the same document as docs/schemas/meridian.repro.training.v1.schema.json */
  var SCHEMA = {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://kukirin-ui.github.io/meridian/schemas/meridian.repro.training.v1.schema.json",
    "title": "meridian.repro.training.v1",
    "description": "One training record per line (JSONL): a failure Repro Lab recorded, the repair that made it go away, and the proof (3 Sandbox passes and 1 Termux pass). Sanitized with meridian-secrets before it is written. Trust is the trust Core gave the card; a Sandbox proof is OBSERVED, never VERIFIED by the exporter.",
    "type": "object",
    "additionalProperties": false,
    "required": ["schema", "record_id", "card_id", "problem_id", "title", "language", "trust", "trust_source", "failure", "input", "repair", "verification", "environment", "provenance", "timestamps"],
    "properties": {
      "schema": { "const": "meridian.repro.training.v1" },
      "record_id": { "type": "string", "pattern": "^[0-9a-f]{64}$" },
      "card_id": { "type": "string", "pattern": "^repro-[a-z0-9]{3,57}$" },
      "problem_id": { "type": "string", "pattern": "^[a-z0-9]{3,57}$" },
      "title": { "type": "string", "minLength": 1, "maxLength": 120 },
      "language": { "enum": ["bash", "python", "javascript", "c", "cpp", "rust", "go", "lua", "ruby"] },
      "trust": { "enum": ["OBSERVED", "VERIFIED"] },
      "trust_source": { "const": "core" },
      "failure": {
        "type": "object",
        "additionalProperties": false,
        "required": ["signature", "exit_code", "error", "output_tail", "recorded_by", "env_hash"],
        "properties": {
          "signature": { "type": "string", "minLength": 3, "maxLength": 400 },
          "exit_code": { "type": "integer", "minimum": 1, "maximum": 255 },
          "error": { "type": "string", "minLength": 1, "maxLength": 400 },
          "output_tail": { "type": "string", "minLength": 1, "maxLength": 4000 },
          "recorded_by": { "enum": ["termux", "sandbox"] },
          "env_hash": { "type": "string", "minLength": 1, "maxLength": 300 }
        }
      },
      "input": {
        "type": "object",
        "additionalProperties": false,
        "required": ["commands", "expect", "files", "minimized"],
        "properties": {
          "commands": { "type": "array", "minItems": 1, "maxItems": 20, "items": { "type": "string", "minLength": 1, "maxLength": 2000 } },
          "expect": { "const": "fail" },
          "minimized": { "type": "boolean" },
          "files": {
            "type": "array", "minItems": 1, "maxItems": 50,
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["path", "text", "sha256"],
              "properties": {
                "path": { "type": "string", "pattern": "^[A-Za-z0-9 ._/-]{1,239}$" },
                "text": { "type": "string", "maxLength": 12000 },
                "sha256": { "type": ["string", "null"], "pattern": "^[0-9a-f]{64}$" }
              }
            }
          }
        }
      },
      "repair": {
        "type": "object",
        "additionalProperties": false,
        "required": ["kind", "ref", "description", "diff"],
        "properties": {
          "kind": { "enum": ["recipe", "environment"] },
          "ref": { "type": "string", "minLength": 1, "maxLength": 300 },
          "description": { "type": "string", "minLength": 1, "maxLength": 4000 },
          "diff": { "type": "string", "pattern": "^--- ", "minLength": 10, "maxLength": 12000 }
        }
      },
      "verification": {
        "type": "object",
        "additionalProperties": false,
        "required": ["protocol", "sandbox_passes", "termux_passes", "failure_gone", "runs"],
        "properties": {
          "protocol": { "const": "repro-proof/1" },
          "sandbox_passes": { "const": 3 },
          "termux_passes": { "const": 1 },
          "failure_gone": { "type": "string", "minLength": 3, "maxLength": 400 },
          "runs": {
            "type": "array", "minItems": 4, "maxItems": 4,
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["via", "state", "exit_code", "ms"],
              "properties": {
                "via": { "enum": ["sandbox", "termux"] },
                "state": { "const": "pass" },
                "exit_code": { "const": 0 },
                "ms": { "type": "integer", "minimum": 0 }
              }
            }
          }
        }
      },
      "environment": {
        "type": "object",
        "additionalProperties": false,
        "required": ["before", "after"],
        "properties": {
          "before": { "$ref": "#/$defs/env" },
          "after": { "$ref": "#/$defs/env" }
        }
      },
      "provenance": {
        "type": "object",
        "additionalProperties": false,
        "required": ["app", "module", "source", "exporter", "sanitizer", "secrets_masked"],
        "properties": {
          "app": { "const": "parallel" },
          "module": { "const": "repro-lab" },
          "source": { "type": "string", "minLength": 1, "maxLength": 40 },
          "exporter": { "const": "meridian-repro-train/1" },
          "sanitizer": { "const": "meridian-secrets" },
          "secrets_masked": { "type": "integer", "minimum": 0 }
        }
      },
      "timestamps": {
        "type": "object",
        "additionalProperties": false,
        "required": ["captured_at", "failed_at", "proven_at", "exported_at"],
        "properties": {
          "captured_at": { "$ref": "#/$defs/time" },
          "failed_at": { "$ref": "#/$defs/time" },
          "proven_at": { "$ref": "#/$defs/time" },
          "exported_at": { "$ref": "#/$defs/time" }
        }
      }
    },
    "$defs": {
      "time": { "type": "string", "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{3})?Z$" },
      "env": {
        "type": "object",
        "additionalProperties": false,
        "required": ["hash", "android", "kernel", "termux", "pkgs", "tools"],
        "properties": {
          "hash": { "type": "string", "minLength": 1, "maxLength": 300 },
          "android": { "type": "string", "maxLength": 100 },
          "kernel": { "type": "string", "maxLength": 200 },
          "termux": { "type": "string", "maxLength": 100 },
          "pkgs": { "type": "string", "maxLength": 100 },
          "model": { "type": "string", "maxLength": 100 },
          "tools": { "type": "object", "additionalProperties": { "type": "string", "maxLength": 200 } }
        }
      }
    }
  };

  /* ---------------------------------------------------------------- a JSON Schema check (the keywords SCHEMA uses) */
  /* draft 2020-12 subset: type, const, enum, pattern, minLength, maxLength, minimum, maximum, required, properties,
     additionalProperties (false or a schema), items, minItems, maxItems, $ref to #/$defs. An unknown keyword is an error,
     so a schema change the checker does not understand fails loudly instead of passing silently */
  var KNOWN = { "$schema": 1, "$id": 1, title: 1, description: 1, "$defs": 1, type: 1, "const": 1, "enum": 1, pattern: 1, minLength: 1, maxLength: 1, minimum: 1, maximum: 1,
    required: 1, properties: 1, additionalProperties: 1, items: 1, minItems: 1, maxItems: 1, "$ref": 1 };
  function typeOk(v, t) {
    if (t === "null") return v === null;
    if (t === "array") return Array.isArray(v);
    if (t === "object") return v !== null && typeof v === "object" && !Array.isArray(v);
    if (t === "integer") return typeof v === "number" && isFinite(v) && Math.floor(v) === v;
    if (t === "number") return typeof v === "number" && isFinite(v);
    return typeof v === t;
  }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function check(v, s, path, root, errs) {
    if (s.$ref) {
      var m = /^#\/\$defs\/([A-Za-z0-9_]+)$/.exec(s.$ref);
      if (!m || !root.$defs || !root.$defs[m[1]]) { errs.push(path + ": unknown $ref " + s.$ref); return; }
      check(v, root.$defs[m[1]], path, root, errs); return;
    }
    Object.keys(s).forEach(function (k) { if (!KNOWN[k]) errs.push(path + ": the checker does not know the keyword " + k); });
    if (s.type != null) {
      var ts = [].concat(s.type);
      if (!ts.some(function (t) { return typeOk(v, t); })) { errs.push(path + ": expected " + ts.join(" or ")); return; }
    }
    if ("const" in s && !same(v, s["const"])) errs.push(path + ": must be " + JSON.stringify(s["const"]));
    if (s["enum"] && !s["enum"].some(function (e) { return same(v, e); })) errs.push(path + ": must be one of " + s["enum"].join(", "));
    if (typeof v === "string") {
      if (s.minLength != null && Array.from(v).length < s.minLength) errs.push(path + ": shorter than " + s.minLength);
      if (s.maxLength != null && Array.from(v).length > s.maxLength) errs.push(path + ": longer than " + s.maxLength);
      if (s.pattern != null && !new RegExp(s.pattern, "u").test(v)) errs.push(path + ": does not match " + s.pattern);
    }
    if (typeof v === "number") {
      if (s.minimum != null && v < s.minimum) errs.push(path + ": below " + s.minimum);
      if (s.maximum != null && v > s.maximum) errs.push(path + ": above " + s.maximum);
    }
    if (Array.isArray(v)) {
      if (s.minItems != null && v.length < s.minItems) errs.push(path + ": fewer than " + s.minItems + " items");
      if (s.maxItems != null && v.length > s.maxItems) errs.push(path + ": more than " + s.maxItems + " items");
      if (s.items) v.forEach(function (x, i) { check(x, s.items, path + "[" + i + "]", root, errs); });
    }
    if (typeOk(v, "object")) {
      (s.required || []).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(v, k)) errs.push(path + ": missing " + k); });
      var props = s.properties || {};
      Object.keys(v).forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(props, k)) check(v[k], props[k], path + "." + k, root, errs);
        else if (s.additionalProperties === false) errs.push(path + ": unexpected " + k);
        else if (s.additionalProperties && typeof s.additionalProperties === "object") check(v[k], s.additionalProperties, path + "." + k, root, errs);
      });
    }
  }
  /* validate(record) -> { ok, errors[] }; a record is also refused when it names another schema version */
  function validate(rec, schema) {
    var errs = [];
    if (!typeOk(rec, "object")) return { ok: false, errors: ["$: not an object"] };
    if (rec.schema !== SCHEMA_ID) return { ok: false, errors: ["$.schema: this reader takes " + SCHEMA_ID + " only, not " + JSON.stringify(rec.schema)] };
    try { check(rec, schema || SCHEMA, "$", schema || SCHEMA, errs); } catch (e) { errs.push("$: " + String(e && e.message || e)); }
    return { ok: !errs.length, errors: errs };
  }
  /* parse(text) -> { records, errors[{ line, errors }] }: JSONL read back, every line validated (blank lines refused too) */
  function parse(text) {
    var out = { records: [], errors: [] }, lines = String(text || "").split("\n");
    if (lines[lines.length - 1] === "") lines.pop();
    lines.forEach(function (l, i) {
      var r; try { r = JSON.parse(l); } catch (e) { out.errors.push({ line: i + 1, errors: ["not JSON: " + String(e && e.message || e)] }); return; }
      var v = validate(r); if (v.ok) out.records.push(r); else out.errors.push({ line: i + 1, errors: v.errors });
    });
    return out;
  }

  /* ---------------------------------------------------------------- building one record */
  function S() { return W.MeridianSecrets || null; }
  function iso(t) { var n = Number(t); return isFinite(n) && n > 0 ? new Date(n).toISOString() : null; }
  function sha256(text) {
    if (!(W.crypto && W.crypto.subtle && typeof TextEncoder !== "undefined")) return Promise.reject(new Error("no SHA-256 in this runtime"));
    return W.crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text))).then(function (d) {
      return Array.prototype.map.call(new Uint8Array(d), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    });
  }
  function langOf(paths) {
    for (var i = 0; i < paths.length; i++) { var m = /\.([a-z0-9]+)$/i.exec(paths[i]); if (m && LANGS[m[1].toLowerCase()]) return LANGS[m[1].toLowerCase()]; }
    return "bash";
  }
  function envOut(e) {
    if (!e || typeof e !== "object" || !e.hash) return null;
    var o = { hash: String(e.hash), android: String(e.android || ""), kernel: String(e.kernel || ""), termux: String(e.termux || ""), pkgs: String(e.pkgs || ""), tools: {} };
    if (e.model) o.model = String(e.model);
    Object.keys(e.tools || {}).sort().forEach(function (k) { o.tools[k] = String(e.tools[k]); });
    return o;
  }
  function envLines(e) {
    var l = ["android=" + e.android, "kernel=" + e.kernel, "termux=" + e.termux, "pkgs=" + e.pkgs];
    if (e.model) l.push("model=" + e.model);
    Object.keys(e.tools).sort().forEach(function (k) { l.push("tool:" + k + "=" + e.tools[k]); });
    return l;
  }
  /* a unified diff of two line lists (LCS; both sides are short: an environment or a recipe), one hunk for the whole */
  function unified(a, b, from, to) {
    var n = a.length, m = b.length, L = [], i, j;
    for (i = 0; i <= n; i++) { L.push(new Array(m + 1).fill(0)); }
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    var out = [], changed = false; i = 0; j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { out.push(" " + a[i]); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) { out.push("-" + a[i]); i++; changed = true; }
      else { out.push("+" + b[j]); j++; changed = true; }
    }
    while (i < n) { out.push("-" + a[i++]); changed = true; }
    while (j < m) { out.push("+" + b[j++]); changed = true; }
    if (!changed) return "";
    return "--- " + from + "\n+++ " + to + "\n@@ -" + (n ? 1 : 0) + "," + n + " +" + (m ? 1 : 0) + "," + m + " @@\n" + out.join("\n") + "\n";
  }

  function countOf(c) { return typeof c === "number" ? c : c && typeof c.masked === "number" ? c.masked : 0; }
  /* how many secrets the mask finds in a value's strings (a field whose name says secret counts once) */
  function countDeep(v, sec) {
    if (typeof v === "string") return countOf(sec.count(v));
    if (Array.isArray(v)) return v.reduce(function (n, x) { return n + countDeep(x, sec); }, 0);
    if (v && typeof v === "object") return Object.keys(v).reduce(function (n, k) { return n + (typeof sec.secretName === "function" && sec.secretName(k) && typeof v[k] === "string" && v[k] ? 1 : countDeep(v[k], sec)); }, 0);
    return 0;
  }
  /* eligibility: the reasons a problem's evidence is not a training record ([] = eligible). Only Repro's and Core's facts */
  function ineligible(ev) {
    var why = [];
    if (!ev || ev.ok === false) return [ev && ev.why || "No evidence."];
    var p = ev.proven;
    if (ev.expect !== "fail") why.push("It is expected to pass: there is no failure and repair to learn from.");
    if (!p) why.push("Not proven (repro-proof/1 did not pass, or a regression took the proof back).");
    else {
      if (p.protocol !== "repro-proof/1") why.push("The proof is not repro-proof/1.");
      var runs = Array.isArray(p.runs) ? p.runs : [];
      var sb = runs.filter(function (r) { return r && r.via === "sandbox"; }), tx = runs.filter(function (r) { return r && r.via === "termux"; });
      if (runs.length !== 4 || sb.length !== 3 || tx.length !== 1) why.push("The proof does not have exactly 3 Sandbox runs and 1 Termux run.");
      if (runs.some(function (r) { return !r || r.state !== "pass" || r.code !== 0; })) why.push("Not every proof run is a resolved pass with exit code 0.");
      var t = p.core && p.core.trust;
      if (!t) why.push(p.core && p.core.queued ? "Core has not taken the proof yet (queued), so it has no trust to export." : "Core gave the proof no trust, so it is not exported.");
      else if (t !== "OBSERVED" && t !== "VERIFIED") why.push("Core's trust for it is " + t + ", below OBSERVED.");
    }
    if (ev.regressedSince) why.push("It is " + ev.status + " now, not fixed.");
    return why;
  }
  /* completeness: the reasons the evidence cannot make a full record ([] = complete) */
  function incomplete(ev) {
    var why = [], f = ev.failure;
    if (!f) why.push("No failure was recorded.");
    else {
      if (!f.sig) why.push("The failure has no signature.");
      if (!(typeof f.code === "number" && f.code >= 1 && f.code <= 255)) why.push("The failing run's exit code is not kept.");
      if (!f.out || !String(f.out).trim()) why.push("The failing run's output is not kept.");
      if (!f.env) why.push("The environment it failed in is not recorded.");
      if (!f.at) why.push("When it failed is not recorded.");
    }
    if (!ev.cmds || !ev.cmds.length || ev.cmds.some(function (c) { return !String(c).trim(); })) why.push("No commands.");
    if (!ev.files) why.push("The files could not be read.");
    else if (!ev.files.length) why.push("No files.");
    else if (ev.files.length > FILES_MAX) why.push("More than " + FILES_MAX + " files.");
    else if (ev.files.some(function (x) { return String(x.text).length > FILE_TEXT_MAX; })) why.push("A file is longer than " + FILE_TEXT_MAX + " characters.");
    if (!envOut(ev.envBefore)) why.push("The environment at capture is not recorded.");
    if (!envOut(ev.envAfter)) why.push("The environment at the proof is not recorded.");
    if (ev.recipe && ev.recipe.missing) why.push("The linked recipe " + ev.recipe.id + " no longer exists.");
    if (!ev.recipe && f && ev.proven && f.env === ev.proven.env) why.push("No recipe and the environment did not change: nothing is known to have fixed it.");
    if (!ev.capturedAt || !ev.proven || !ev.proven.at) why.push("The times are not recorded.");
    return why;
  }
  /* build(evidence, exportedAt) -> Promise { ok, record } or { ok: false, why[] }: masked, then validated */
  function build(ev, exportedAt) {
    var bad = ineligible(ev); if (bad.length) return Promise.resolve({ ok: false, id: ev && ev.id, eligible: false, why: bad });
    bad = incomplete(ev); if (bad.length) return Promise.resolve({ ok: false, id: ev.id, eligible: true, why: bad });
    var sec = S();
    if (!sec || typeof sec.deep !== "function" || typeof sec.count !== "function") return Promise.resolve({ ok: false, id: ev.id, eligible: true, why: ["The family's secret sanitizer (MeridianSecrets) is not loaded, so nothing is exported."] });
    var shaChecks = ev.minimized ? Promise.resolve(ev.files.map(function () { return null; })) : Promise.all(ev.files.map(function (x) { return sha256(x.text); }));
    return shaChecks.then(function (hs) {
      if (!ev.minimized) {
        var moved = ev.files.filter(function (x, i) { return !ev.sha || ev.sha[x.path] !== hs[i]; }).map(function (x) { return x.path; });
        if (moved.length) return { ok: false, id: ev.id, eligible: true, why: ["These files are not the captured ones any more (SHA-256 differs): " + moved.join(", ")] };
      }
      var before = envOut(ev.envBefore), after = envOut(ev.envAfter), f = ev.failure, p = ev.proven;
      var envDiff = unified(envLines(before), envLines(after), "environment@" + before.hash, "environment@" + after.hash);
      var kind = ev.recipe ? "recipe" : "environment", diff, desc, ref;
      if (kind === "recipe") {
        diff = envDiff + unified([], ev.recipe.steps, "/dev/null", "recipe/" + ev.recipe.id + ".sh");
        desc = ev.recipe.text; ref = ev.recipe.id;
      } else {
        diff = envDiff;
        var changes = diff.split("\n").filter(function (l) { return /^[+-][^+-]/.test(l); });
        desc = "The failure went away after the phone's environment changed (no recipe was linked). Changed: " + changes.join("; ");
        ref = before.hash + " -> " + after.hash;
      }
      if (diff.length > 12000) return { ok: false, id: ev.id, eligible: true, why: ["The repair's diff is longer than 12,000 characters. Cut, it would teach a repair that does not work."] };
      if (!diff) return { ok: false, id: ev.id, eligible: true, why: ["The repair has no diff (the recipe has no steps and the recorded environment did not change)."] };
      var raw = {
        schema: SCHEMA_ID, record_id: "", card_id: ev.card, problem_id: ev.id, title: String(ev.title || ev.cmds[0]).slice(0, 120), language: langOf(ev.files.map(function (x) { return x.path; })),
        trust: p.core.trust, trust_source: "core",
        failure: { signature: String(f.sig).slice(0, 400), exit_code: f.code, error: (W.MeridianRepro && MeridianRepro.errorLine ? MeridianRepro.errorLine(f.out) : String(f.out).trim().split("\n").pop()).slice(0, 400) || String(f.sig).slice(0, 400),
          output_tail: String(f.out).slice(-4000), recorded_by: f.via === "sandbox" ? "sandbox" : "termux", env_hash: String(f.env) },
        input: { commands: ev.cmds.map(String), expect: "fail", minimized: !!ev.minimized, files: ev.files.map(function (x, i) { return { path: x.path, text: String(x.text), sha256: hs[i] }; }) },
        repair: { kind: kind, ref: String(ref).slice(0, 300), description: String(desc).slice(0, 4000), diff: diff },
        verification: { protocol: p.protocol, sandbox_passes: 3, termux_passes: 1, failure_gone: String(p.was || f.sig).slice(0, 400),
          runs: p.runs.map(function (r) { return { via: r.via, state: r.state, exit_code: r.code, ms: Math.max(0, Math.round(Number(r.ms) || 0)) }; }) },
        environment: { before: before, after: after },
        provenance: { app: "parallel", module: "repro-lab", source: String(ev.source || "hand").slice(0, 40), exporter: EXPORTER, sanitizer: "meridian-secrets", secrets_masked: 0 },
        timestamps: { captured_at: iso(ev.capturedAt), failed_at: iso(f.at), proven_at: iso(p.at), exported_at: iso(exportedAt) }
      };
      /* masked before anything is checked or written; the count is of what the mask found in this record */
      var found = countDeep(raw, sec);
      var rec = sec.deep(raw);
      rec.provenance.secrets_masked = found;
      /* masking may change a file's text: its SHA-256 then names the captured file, not this text, so it is dropped */
      rec.input.files.forEach(function (x, i) { if (x.text !== raw.input.files[i].text) x.sha256 = null; });
      return sha256([rec.card_id, rec.failure.signature, rec.repair.kind, rec.repair.ref, rec.repair.diff].join("\n")).then(function (rid) {
        rec.record_id = rid;
        var v = validate(rec);
        if (!v.ok) return { ok: false, id: ev.id, eligible: true, why: ["The record does not match " + SCHEMA_ID + ": " + v.errors.slice(0, 6).join("; ")] };
        var line = JSON.stringify(rec);
        if ((typeof sec.scan === "function" ? sec.scan(line) : []).length || countOf(sec.count(line))) return { ok: false, id: ev.id, eligible: true, why: ["The serialized record still holds what looks like a secret, so it is not exported."] };
        return { ok: true, id: ev.id, record: rec, line: line };
      });
    }, function (e) { return { ok: false, id: ev.id, eligible: true, why: ["The files' SHA-256 could not be computed: " + String(e && e.message || e)] }; });
  }

  /* ---------------------------------------------------------------- the export */
  /* collect(ids?) -> Promise { records[], lines[], rejected[{ id, eligible, why[] }], duplicates } for every kept problem
     (or the given ids), in Repro's order; nothing is written */
  function collect(ids) {
    var R = W.MeridianRepro;
    if (!R || typeof R.evidenceOf !== "function" || typeof R.list !== "function") return Promise.resolve({ ok: false, why: "Repro Lab is not loaded.", records: [], lines: [], rejected: [], duplicates: 0 });
    var list = ids ? [].concat(ids) : R.list().map(function (b) { return b.id; }), at = Date.now();
    var out = { ok: true, records: [], lines: [], rejected: [], duplicates: 0, at: at }, seen = {};
    return list.reduce(function (pr, id) {
      return pr.then(function () {
        return Promise.resolve(R.evidenceOf(id)).then(function (ev) { return build(ev, at); }, function (e) { return { ok: false, id: id, eligible: false, why: ["Repro gave no evidence: " + String(e && e.message || e)] }; })
          .then(function (r) {
            if (!r.ok) { out.rejected.push({ id: r.id || id, eligible: !!r.eligible, why: r.why }); return; }
            if (seen[r.record.record_id]) { out.duplicates++; return; }
            seen[r.record.record_id] = true; out.records.push(r.record); out.lines.push(r.line);
          });
      });
    }, Promise.resolve()).then(function () { return out; });
  }
  /* exportAll(ids?) -> Promise: collect, then one JSONL file through MeridianRepro.writeTraining, its SHA-256 and line count
     compared with what was sent; the file is read back and every line validated before ok is said */
  function exportAll(ids) {
    return collect(ids).then(function (c) {
      if (!c.ok) return c;
      if (!c.lines.length) return { ok: false, empty: true, why: "No proven, complete problem to export.", rejected: c.rejected, duplicates: c.duplicates, records: 0 };
      var text = c.lines.join("\n") + "\n", back = parse(text);
      if (back.errors.length || back.records.length !== c.lines.length) return { ok: false, why: "The JSONL did not read back as " + SCHEMA_ID + ".", rejected: c.rejected };
      var name = "repro-training-" + new Date(c.at).toISOString().slice(0, 10).replace(/-/g, "") + ".v1.jsonl";
      return Promise.all([sha256(text), W.MeridianRepro.writeTraining(name, text)]).then(function (x) {
        var h = x[0], w = x[1] || {};
        if (!w.ok) return { ok: false, why: w.why || "The file was not written.", rejected: c.rejected, records: 0 };
        if (w.sha256 !== h || w.lines !== c.lines.length) return { ok: false, why: "Termux's file is not what was sent (SHA-256 or line count differs).", path: w.path, rejected: c.rejected, records: 0 };
        return { ok: true, path: w.path, sha256: h, records: c.lines.length, ids: c.records.map(function (r) { return r.problem_id; }), recordIds: c.records.map(function (r) { return r.record_id; }), duplicates: c.duplicates, rejected: c.rejected, schema: SCHEMA_ID };
      });
    });
  }

  W.MeridianReproTrain = { schema: SCHEMA, schemaId: SCHEMA_ID, exporter: EXPORTER, validate: validate, parse: parse, ineligible: ineligible, incomplete: incomplete,
    build: build, collect: collect, export: exportAll, unified: unified };
})(typeof window !== "undefined" ? window : globalThis);
