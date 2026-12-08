// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 62-109 (db)
    static synchronized SQLiteConnection db(Context c) {
        if (db != null) return db;
        app = c.getApplicationContext();
        db = new BundledSQLiteDriver().open(app.getDatabasePath("meridian-mind.db").getAbsolutePath());
        exec("PRAGMA journal_mode=WAL");
        exec("CREATE TABLE IF NOT EXISTS doc (id TEXT PRIMARY KEY, kind TEXT NOT NULL, url TEXT, title TEXT, body TEXT,"
            + " trust TEXT NOT NULL, app TEXT NOT NULL, hash TEXT NOT NULL, sim INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0,"
            + " at INTEGER NOT NULL)");
        exec("CREATE UNIQUE INDEX IF NOT EXISTS doc_hash ON doc(kind, hash)");
        /* passages of documents and the text of cards, one full-text index; doc and kind are stored, not indexed */
        exec("CREATE VIRTUAL TABLE IF NOT EXISTS text_fts USING fts5(title, text, doc UNINDEXED, kind UNINDEXED,"
            + " tokenize='unicode61 remove_diacritics 2')");
        exec("CREATE TABLE IF NOT EXISTS outcome (n INTEGER PRIMARY KEY, learner TEXT NOT NULL, action TEXT NOT NULL, ctx TEXT,"
            + " reward REAL NOT NULL, evidence TEXT, card TEXT, at INTEGER NOT NULL)");
        exec("CREATE TABLE IF NOT EXISTS arm (key TEXT PRIMARY KEY, alpha REAL NOT NULL, beta REAL NOT NULL, n INTEGER NOT NULL, at INTEGER NOT NULL)");
        /* records the Caretaker took out (duplicates, records that kept failing): kept whole for 90 days, restorable */
        exec("CREATE TABLE IF NOT EXISTS retired (id TEXT PRIMARY KEY, kind TEXT NOT NULL, row TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL)");
        /* 3.0.00 one library: the fix library (was family-library.db) and the learned cards (was namespace learned.c in
           family-data.db) live here too, so the suite's knowledge is in one place and one mirror shows all of it.
           lib_cards keeps LibStore's columns; lib_fts is its own index (sig, error text, file, code), the way LibCards ranks. */
        exec("CREATE TABLE IF NOT EXISTS lib_cards (n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, dkey TEXT NOT NULL UNIQUE, lang TEXT NOT NULL,"
            + " source TEXT NOT NULL, json TEXT NOT NULL, count INTEGER NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'fix', ckey TEXT NOT NULL DEFAULT '')");
        exec("CREATE INDEX IF NOT EXISTS lib_cards_at ON lib_cards (at)");
        exec("CREATE INDEX IF NOT EXISTS lib_cards_ckey ON lib_cards (ckey)");
        exec("CREATE VIRTUAL TABLE IF NOT EXISTS lib_fts USING fts5(sig, etext, file, code, tokenize='unicode61 remove_diacritics 2')");
        /* rows of the family namespaces the Mind now owns (learned.c): the same (ns, k, v, t) shape and rules as family-data */
        exec("CREATE TABLE IF NOT EXISTS kv (ns TEXT NOT NULL, k TEXT NOT NULL, v TEXT, t INTEGER NOT NULL, PRIMARY KEY (ns, k))");
        exec("CREATE INDEX IF NOT EXISTS kv_t ON kv (ns, t, k)");
        exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
        /* Constitution C8 and the Knowledge Immune System: where a record's trust was earned, and records kept out of advice */
        try { exec("ALTER TABLE doc ADD COLUMN env TEXT NOT NULL DEFAULT ''"); } catch (Throwable alreadyThere) { }
        try { exec("ALTER TABLE doc ADD COLUMN quarantine TEXT NOT NULL DEFAULT ''"); } catch (Throwable alreadyThere) { }
        /* the Proof Engine (Constitution C4): every consequential action's eight parts, the decision and the verification */
        exec("CREATE TABLE IF NOT EXISTS proof (id TEXT PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, json TEXT NOT NULL,"
            + " missing TEXT NOT NULL, decision TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT -1, result TEXT NOT NULL DEFAULT '', env TEXT NOT NULL)");
        /* the Trust Ledger: append-only, each record chained to the one before by SHA-256 */
        exec("CREATE TABLE IF NOT EXISTS trust (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, at INTEGER NOT NULL,"
            + " event TEXT NOT NULL, actor TEXT NOT NULL, subject TEXT NOT NULL, decision TEXT NOT NULL, reason TEXT NOT NULL,"
            + " prev TEXT NOT NULL, digest TEXT NOT NULL UNIQUE)");
        /* 3.0.00 episodes (Episodes.java): every app's work with its result and evidence, one store for examples and training */
        exec("CREATE TABLE IF NOT EXISTS episode (n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, app TEXT NOT NULL, slot TEXT NOT NULL, model TEXT NOT NULL,"
            + " teacher TEXT NOT NULL, prompt TEXT NOT NULL, reply TEXT NOT NULL, reward REAL NOT NULL, evidence TEXT NOT NULL, trust TEXT NOT NULL,"
            + " env TEXT NOT NULL DEFAULT '', hash TEXT NOT NULL UNIQUE, at INTEGER NOT NULL)");
        exec("CREATE INDEX IF NOT EXISTS episode_slot ON episode (slot, n)");
        exec("CREATE VIRTUAL TABLE IF NOT EXISTS episode_fts USING fts5(prompt, slot UNINDEXED, id UNINDEXED, tokenize='unicode61 remove_diacritics 2')");
        try { Library.migrate(app); } catch (Throwable t) { android.util.Log.w("MeridianMind", "move into the one library: " + t); }
        return db;
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 205-341 (put)
    static JSONObject put(JSONObject in, String caller) throws Exception {
        String kind = in.optString("kind", "card");
        if (!kind.matches("doc|card|skill|ctx")) throw new IllegalArgumentException("kind must be doc, card, skill or ctx");
        /* 3.0.1.4 an app's own record under a stable id (CardRules): retire: true moves it to "retired" (restorable for
           90 days, the Caretaker's way); nothing is deleted (Constitution C3) */
        String own = "core".equals(caller) ? "" : clip(in.optString("id", ""), 64);
        if (in.optBoolean("retire", false)) {
            if (own.isEmpty()) throw new IllegalArgumentException("retire needs the id of the app's own record");
            List<JSONObject> ex = run("SELECT app, kind FROM doc WHERE id=?", new Object[] { own }, "app", "kind");
            if (ex.isEmpty()) return new JSONObject().put("ok", true).put("id", own).put("retired", false);
            if (CardRules.decide(caller, kind, ex.get(0).getString("app"), ex.get(0).getString("kind")) != CardRules.Act.UPDATE)
                throw new IllegalArgumentException("that id is not this app's " + kind);
            retire(own, clip("retired by its app (" + caller + "): " + in.optString("reason", "removed by the owner"), 300), caller);
            writes++;
            queueMirror();
            return new JSONObject().put("ok", true).put("id", own).put("retired", true);
        }
        String title = clip(in.optString("title", ""), 300), url = clip(in.optString("url", ""), 2000);
        String body = in.optString("doc".equals(kind) ? "text" : "body", "");
        if (body.trim().isEmpty()) throw new IllegalArgumentException("nothing to store");
        /* a document of any size comes in parts (Binder carries about 1 MB per call): part 1 creates it, later parts add to it */
        int part = in.optInt("part", 0);
        if ("doc".equals(kind) && part > 1) {
            String did = in.optString("id", "");
            if (run("SELECT id FROM doc WHERE id=? AND kind='doc' AND app=?", new Object[] { did, caller }, "id").isEmpty())
                throw new IllegalArgumentException("part " + part + " of a document that is not there (send part 1 first, with its id)");
            int chunks = 0;
            for (String piece : split(body, CHUNK)) { run("INSERT INTO text_fts (title, text, doc, kind) VALUES (?,?,?,?)", new Object[] { title, piece, did, kind }); chunks++; }
            writes++; queueMirror();
            return new JSONObject().put("ok", true).put("id", did).put("part", part).put("chunks", chunks);
        }
        Kernel.Trust asked = Kernel.Trust.of(in.optString("trust", "UNVERIFIED"));
        /* a writer may say where it came from (SOURCE at most); only Core's evidence raises it further */
        Kernel.Trust trust = asked.ordinal() > Kernel.Trust.SOURCE.ordinal() && !"core".equals(caller) ? Kernel.Trust.SOURCE : asked;
        List<String> toks = Kernel.Text.tokens(title + " " + body);
        String hash = sha256(String.join(" ", toks));
        long sim = Kernel.Text.simhash(toks);
        JSONObject res = new JSONObject().put("ok", true);
        /* 3.0.1.4 an app's put with an id: that id is the record (CardRules). Its own record changes in place, with no
           near-copy check (a status that changes by one word is still the same card); another app's id is refused. */
        if (!own.isEmpty() && !"doc".equals(kind)) {
            if (!CardRules.validId(own)) throw new IllegalArgumentException("an app's id is 3 to 64 lowercase letters, digits and dashes, starting with a letter");
            List<JSONObject> ex = run("SELECT app, kind, trust FROM doc WHERE id=?", new Object[] { own }, "app", "kind", "trust");
            CardRules.Act act = CardRules.decide(caller, kind, ex.isEmpty() ? null : ex.get(0).getString("app"), ex.isEmpty() ? null : ex.get(0).getString("kind"));
            if (act == CardRules.Act.REFUSE) return res.put("ok", false).put("why", "that id already belongs to another record");
            List<JSONObject> clash = run("SELECT id FROM doc WHERE kind=? AND hash=? AND id<>?", new Object[] { kind, hash, own }, "id");
            if (!clash.isEmpty()) return res.put("ok", false).put("why", "the same text is already stored as " + clash.get(0).getString("id"));
            long now = System.currentTimeMillis();
            String kept = act == CardRules.Act.UPDATE ? CardRules.keptTrust(ex.get(0).getString("trust"), trust.name()) : trust.name();
            if (act == CardRules.Act.UPDATE)
                run("UPDATE doc SET url=?, title=?, body=?, trust=?, hash=?, sim=?, at=? WHERE id=?", new Object[] { url, title, body, kept, hash, sim, now, own });
            else
                run("INSERT INTO doc (id, kind, url, title, body, trust, app, hash, sim, at) VALUES (?,?,?,?,?,?,?,?,?,?)", new Object[] { own, kind, url, title, body, kept, caller, hash, sim, now });
            run("DELETE FROM text_fts WHERE doc=?", new Object[] { own });
            run("INSERT INTO text_fts (title, text, doc, kind) VALUES (?,?,?,?)", new Object[] { title, body, own, kind });
            ledger(act == CardRules.Act.UPDATE ? "knowledge.update" : "knowledge.put", caller, kind + ":" + own, kept, clip(title, 200));
            writes++;
            queueMirror();
            return res.put("id", own).put("updated", act == CardRules.Act.UPDATE).put("trust", kept);
        }
        /* A library fix (url lib:<id>) updates only the row that already belongs to that library id.
           A reused id is left alone. Trust never falls from phone VERIFIED to a sandbox OBSERVED,
           and text outside this library's own block stays. */
        boolean libraryCard = "core".equals(caller) && url.startsWith("lib:") && !"doc".equals(kind);
        String libId = libraryCard ? url.substring("lib:".length()) : "";
        String requested = clip(in.optString("id", ""), 64);
        String insertId = null;
        if (libraryCard && !libId.isEmpty()) {
            JSONObject byUrl = libraryRow(kind, "lib:" + libId, "");
            JSONObject byReq = requested.isEmpty() ? null : libraryRow(kind, "", requested);
            JSONObject byLib = libId.equals(requested) ? byReq : libraryRow(kind, "", libId);
            String oid = LibCards.recoverTarget(libId, cell(byUrl, "id"), requested, cell(byReq, "url"), cell(byReq, "body"), cell(byLib, "url"), cell(byLib, "body"));
            JSONObject ours = rowNamed(oid, byUrl, byReq, byLib);
            if (ours != null) {
                String keptTrust = LibCards.keepTrust(cell(ours, "trust"), trust.name());
                String keptTitle = LibCards.keepTitle(cell(ours, "title"), title, libId);
                String keptBody = LibCards.mergeKnowledge(cell(ours, "body"), body);
                List<String> ktoks = Kernel.Text.tokens(keptTitle + " " + keptBody);
                String khash = sha256(String.join(" ", ktoks));
                long ksim = Kernel.Text.simhash(ktoks);
                String keptId = cell(ours, "id");
                run("UPDATE doc SET url=?, title=?, body=?, trust=?, app=?, hash=?, sim=?, at=? WHERE id=?",
                    new Object[] { url, keptTitle, keptBody, keptTrust, caller, khash, ksim, System.currentTimeMillis(), keptId });
                run("DELETE FROM text_fts WHERE doc=?", new Object[] { keptId });
                run("INSERT INTO text_fts (title, text, doc, kind) VALUES (?,?,?,?)", new Object[] { keptTitle, keptBody, keptId, kind });
                ledger("knowledge.put", caller, kind + ":" + keptId, keptTrust, clip(keptTitle, 200));
                writes++;
                queueMirror();
                return res.put("id", keptId).put("merged", true).put("trust", keptTrust);
            }
            boolean linkedOurs = byReq != null && LibCards.sameLibraryCard(cell(byReq, "url"), cell(byReq, "body"), libId);
            boolean libraryOurs = byLib != null && LibCards.sameLibraryCard(cell(byLib, "url"), cell(byLib, "body"), libId);
            insertId = LibCards.libraryTarget(libId, requested, byReq != null, linkedOurs, byLib != null, libraryOurs);
        }
        /* exact copy (same tokens): the same record. A library card adopts that copy only when it is already its own row. */
        List<JSONObject> same = run("SELECT id FROM doc WHERE kind=? AND hash=?", new Object[] { kind, hash }, "id");
        if (!same.isEmpty()) {
            String sid = same.get(0).getString("id");
            if (!libraryCard) return res.put("id", sid).put("dup", "exact").put("trust", trust.name());
            JSONObject meta = libraryRow(kind, "", sid);
            if (meta != null && LibCards.sameLibraryCard(cell(meta, "url"), cell(meta, "body"), libId)) {
                String keptTrust = LibCards.keepTrust(cell(meta, "trust"), trust.name());
                // Identity was confirmed from the Library block. Repair the
                // canonical URL even when this exact-duplicate path is reached
                // before the normal Library update path.
                run("UPDATE doc SET url=?, trust=?, app=?, at=? WHERE id=?",
                    new Object[] { url, keptTrust, caller, System.currentTimeMillis(), sid });
                ledger("knowledge.put", caller, kind + ":" + sid, keptTrust, clip(title, 200));
                writes++;
                queueMirror();
                return res.put("id", sid).put("dup", "exact").put("trust", keptTrust);
            }
        }
        /* near copy: SimHash within 3 bits among the closest full-text hits */
        /* the first part of a large document is only its beginning: a near-copy check on it would misjudge; exact copies still count */
        String near = part == 1 || libraryCard ? null : nearCopy(kind, toks, sim);
        if (near != null) return res.put("id", near).put("dup", "near");
        String id = insertId != null ? insertId : in.optString("id", "");
        if (id.isEmpty() || id.length() > 64) id = kind.charAt(0) + "-" + UUID.randomUUID().toString().substring(0, 13);
        if (libraryCard) {
            JSONObject taken = libraryRow(kind, "", id);
            if (taken != null && !LibCards.sameLibraryCard(cell(taken, "url"), cell(taken, "body"), libId))
                return res.put("ok", false).put("why", "that id already belongs to a different card");
        }
        long at = System.currentTimeMillis();
        run("INSERT OR REPLACE INTO doc (id, kind, url, title, body, trust, app, hash, sim, at) VALUES (?,?,?,?,?,?,?,?,?,?)",
            new Object[] { id, kind, url, title, "doc".equals(kind) ? clip(body, 600) : body, trust.name(), caller, hash, sim, at });
        run("DELETE FROM text_fts WHERE doc=?", new Object[] { id });
        int chunks = 0;
        if ("doc".equals(kind)) {
            for (String passage : split(body, CHUNK)) { run("INSERT INTO text_fts (title, text, doc, kind) VALUES (?,?,?,?)", new Object[] { title, passage, id, kind }); chunks++; }
        } else run("INSERT INTO text_fts (title, text, doc, kind) VALUES (?,?,?,?)", new Object[] { title, body, id, kind });
        ledger("knowledge.put", caller, kind + ":" + id, trust.name(), clip(title, 200));
        writes++;
        queueMirror();
        return res.put("id", id).put("chunks", chunks).put("trust", trust.name());
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 379-457 (query)
    /**
     * Full-text search with FTS5's BM25, then a second rank: the record's trust and how often its use succeeded (the
     * Learning Kernel's arm for that record). The answer says why each hit ranks where it does.
     */
    static JSONObject query(JSONObject in) throws Exception {
        List<String> toks = Kernel.Text.tokens(in.optString("q", ""));
        int limit = Math.max(1, Math.min(MAX_LIMIT, in.optInt("limit", 10)));
        JSONArray kinds = in.optJSONArray("kinds");
        String q = ftsQuery(toks, 24);
        JSONArray hits = new JSONArray();
        if (q.isEmpty()) return new JSONObject().put("ok", true).put("hits", hits);
        int offset = Math.max(0, in.optInt("offset", 0));
        boolean quarantined = in.optBoolean("quarantined", false);
        String here = envNow(app);
        List<JSONObject> rows = run("SELECT d.id, d.kind, d.title, f.text, d.trust, d.url, d.env, d.quarantine, -bm25(text_fts, 3.0, 1.0) AS s FROM text_fts f JOIN doc d ON d.id=f.doc"
            + " WHERE text_fts MATCH ? ORDER BY bm25(text_fts, 3.0, 1.0) LIMIT ? OFFSET ?", new Object[] { q, (long) limit * 4, (long) offset },
            "id", "kind", "title", "text", "trust", "url", "env", "quarantine", "#bm25");
        List<JSONObject> scored = new ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (JSONObject h : rows) {
            if (kinds != null && !contains(kinds, h.getString("kind"))) continue;
            if (!seen.add(h.getString("id") + "|" + h.getString("text").hashCode())) continue;
            /* the Knowledge Immune System: quarantined records are not advice unless asked for */
            if (!quarantined && !h.optString("quarantine", "").isEmpty()) continue;
            Kernel.Trust stored = Kernel.Trust.of(h.getString("trust"));
            Kernel.Trust t = Kernel.Env.scoped(stored, h.optString("env", ""), here);
            String note = Kernel.Env.scopeNote(stored, h.optString("env", ""), here);
            double tw = 1 + 0.15 * t.ordinal();
            double use = armMean("use:" + h.getString("id"));
            double score = h.getDouble("bm25") * tw * (0.5 + use);
            h.put("trust", t.name()).put("stored", stored.name()).put("scope", note);
            h.put("score", round(score)).put("why", "bm25 " + round(h.getDouble("bm25")) + " · trust " + t.name() + (note.isEmpty() ? "" : " (" + note + ")") + " · use " + round(use));
            h.remove("env");
            h.remove("bm25");
            h.put("text", clip(h.getString("text"), 1200));
            scored.add(h);
        }
        /* learned cards (indexed from learned.c): trust from their tier, verified on the phone or not */
        if (kinds == null || contains(kinds, "learned")) {
            for (JSONObject h : run("SELECT doc, kind, title, text, -bm25(text_fts, 3.0, 1.0) FROM text_fts WHERE text_fts MATCH ? AND kind='learned'"
                    + " ORDER BY bm25(text_fts, 3.0, 1.0) LIMIT ?", new Object[] { q, (long) limit * 2 }, "doc", "kind", "title", "text", "#bm25")) {
                String key = h.getString("doc").substring("learned:".length());
                List<JSONObject> row = run("SELECT v FROM kv WHERE ns='learned.c' AND k=?", new Object[] { key }, "v");
                String tier = ""; try { tier = new JSONObject(row.get(0).getString("v")).optString("tier", ""); } catch (Throwable ignored) { }
                String tr = CardRules.learnedTrust(tier);   /* 3.0.15: an app's own "verified" is SOURCE, never VERIFIED */
                double use = armMean("use:" + key);
                h.put("id", key).put("trust", tr).put("url", "").put("score", round(h.getDouble("bm25") * (1 + 0.15 * Kernel.Trust.of(tr).ordinal()) * (0.5 + use)))
                    .put("why", "bm25 " + round(h.getDouble("bm25")) + " · learned · " + (tier.isEmpty() ? "not reviewed" : "the app says " + tier + ", Core holds no evidence"));
                h.remove("bm25"); h.remove("doc");
                h.put("text", clip(h.getString("text"), 1200));
                scored.add(h);
            }
        }
        /* the fix library's own index: proven fixes and lessons answer the same query */
        if (kinds == null || contains(kinds, "fix") || contains(kinds, "lesson")) {
            String lq = Library.ftsMatch(toks);
            if (!lq.isEmpty()) for (JSONObject h : run("SELECT c.id, c.kind, f.sig, f.etext, c.count, -bm25(lib_fts, 3.0, 2.0, 1.0, 1.0), c.json FROM lib_fts f JOIN lib_cards c ON c.n=f.rowid"
                    + " WHERE lib_fts MATCH ? ORDER BY bm25(lib_fts, 3.0, 2.0, 1.0, 1.0) LIMIT ?", new Object[] { lq, (long) limit * 2 }, "id", "kind", "title", "text", "%count", "#bm25", "json")) {
                if (kinds != null && !contains(kinds, h.getString("kind"))) continue;
                double use = armMean("use:" + h.getString("id"));
                String tier = "", source = ""; String kid = h.getString("id");
                try {
                    JSONObject card = new JSONObject(h.optString("json", "{}"));
                    tier = card.optString("tier", ""); source = card.optString("source", "");
                    if (!card.optString("knowledgeId", "").isEmpty()) kid = card.optString("knowledgeId", kid);
                } catch (Throwable ignored) { }
                /* the same label as the knowledge card and the mirror: a sandbox pass is never phone-VERIFIED */
                String tr = LibCards.shownTrust(docTrust(kid), h.getString("kind"), tier, source);
                double score = h.getDouble("bm25") * (1 + 0.15 * Kernel.Trust.of(tr).ordinal()) * (0.5 + use) * (1 + 0.05 * Math.log(1 + h.getLong("count")));
                h.put("trust", tr).put("url", "").put("score", round(score)).put("why", "bm25 " + round(h.getDouble("bm25")) + " · " + h.getString("kind") + " · " + (tier.isEmpty() ? "unreviewed" : tier) + " · seen " + h.getLong("count") + "x");
                h.remove("bm25"); h.remove("count"); h.remove("json");
                h.put("text", clip(h.getString("text"), 1200));
                scored.add(h);
            }
        }
        scored.sort((a, b) -> Double.compare(b.optDouble("score"), a.optDouble("score")));
        for (int i = 0; i < Math.min(limit, scored.size()); i++) hits.put(scored.get(i));
        return new JSONObject().put("ok", true).put("hits", hits);
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 459-504 (outcome)
    /**
     * A learner's result. Updates the arm (action, context), and when the outcome names a record (card) and carries evidence,
     * moves that record's trust: reward 1 with evidence = verify-pass (scope "sandbox": measured, OBSERVED at most; 3.0.1.4),
     * reward 0 with evidence = verify-fail. Another app
     * confirming a record it did not write = confirm. Every trust move is a ledger record. Logged on evr.outcome for the others.
     */
    static JSONObject outcome(Context ctx, JSONObject in, String caller) throws Exception {
        String learner = in.optString("learner", caller), action = clip(in.optString("action", ""), 120), c = clip(in.optString("ctx", ""), 64);
        if (!learner.equals(caller) && !"core".equals(caller)) throw new IllegalArgumentException("a learner reports only its own outcomes");
        if (action.isEmpty()) throw new IllegalArgumentException("action is required");
        double reward = Math.max(0, Math.min(1, in.optDouble("reward", -1)));
        if (in.optDouble("reward", -1) < 0) throw new IllegalArgumentException("reward 0..1 is required");
        String evidence = clip(in.optString("evidence", ""), 200), card = clip(in.optString("card", ""), 64);
        long at = System.currentTimeMillis();
        run("INSERT INTO outcome (learner, action, ctx, reward, evidence, card, at) VALUES (?,?,?,?,?,?,?)",
            new Object[] { learner, action, c, reward, evidence, card, at });
        double mean = updateArm(learner + ":" + action + "|" + c, reward);
        JSONObject res = new JSONObject().put("ok", true).put("mean", round(mean));
        if (!card.isEmpty()) {
            updateArm("use:" + card, reward);
            List<JSONObject> rec = run("SELECT trust, app FROM doc WHERE id=?", new Object[] { card }, "trust", "app");
            if (!rec.isEmpty()) {
                Kernel.Trust was = Kernel.Trust.of(rec.get(0).getString("trust"));
                /* 3.0.1.4 scope "sandbox": measured in Parallel's Sandbox, so OBSERVED at most, never phone-VERIFIED (CardRules) */
                Kernel.Trust now = CardRules.afterOutcome(was, reward, !evidence.isEmpty(), in.optString("scope", ""), !rec.get(0).getString("app").equals(learner));
                if (now != was) {
                    run("UPDATE doc SET trust=? WHERE id=?", new Object[] { now.name(), card });
                    /* the trust was earned here: on this phone, this Android (Constitution C8) */
                    if (now.ordinal() >= Kernel.Trust.OBSERVED.ordinal()) run("UPDATE doc SET env=? WHERE id=?", new Object[] { envNow(ctx), card });
                    ledger("trust.move", learner, card, was.name() + "->" + now.name(), clip(action + " " + evidence, 300));
                }
                run("UPDATE doc SET hits=hits+1 WHERE id=?", new Object[] { card });
                res.put("trust", now.name());
            }
        }
        try {
            JSONObject ev = new JSONObject().put("learner", learner).put("action", action).put("reward", reward);
            if (!c.isEmpty()) ev.put("ctx", c);
            if (!evidence.isEmpty()) ev.put("evidence", evidence);
            if (!card.isEmpty()) ev.put("card", card);
            Bundle b = new Bundle(); b.putString("v", ev.toString());
            FamilyDataProvider.handle(ctx, "log", "port.evr.outcome", b);
        } catch (Throwable ignored) { }
        queueMirror();
        return res;
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 860-873 (stats)
    static JSONObject stats() throws Exception {
        return new JSONObject().put("ok", true)
            .put("docs", count("SELECT COUNT(*) FROM doc WHERE kind='doc'"))
            .put("cards", count("SELECT COUNT(*) FROM doc WHERE kind<>'doc'"))
            .put("passages", count("SELECT COUNT(*) FROM text_fts"))
            .put("outcomes", count("SELECT COUNT(*) FROM outcome"))
            .put("fixes", count("SELECT COUNT(*) FROM lib_cards WHERE kind='fix'"))
            .put("lessons", count("SELECT COUNT(*) FROM lib_cards WHERE kind='lesson'"))
            .put("learned", count("SELECT COUNT(*) FROM kv WHERE ns='learned.c'"))
            .put("trust", count("SELECT COUNT(*) FROM trust"))
            .put("episodes", count("SELECT COUNT(*) FROM episode"))
            .put("verifiedEpisodes", count("SELECT COUNT(*) FROM episode WHERE trust='VERIFIED'"))
            .put("mirror", Mirror.version());
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 369-377 (nearCopy)
    private static String nearCopy(String kind, List<String> toks, long sim) throws Exception {
        String q = ftsQuery(toks, 12);
        if (q.isEmpty()) return null;
        for (JSONObject h : run("SELECT d.id, d.sim FROM text_fts f JOIN doc d ON d.id=f.doc WHERE text_fts MATCH ? AND d.kind=? ORDER BY bm25(text_fts) LIMIT 5",
                new Object[] { q, kind }, "id", "%sim")) {
            if (Kernel.Text.hamming(h.getLong("sim"), sim) <= 3) return h.getString("id");
        }
        return null;
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1268-1268 (retire)
    private static void retire(String id, String reason) throws Exception { retire(id, reason, "core"); }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1333-1344 (split)
    static List<String> split(String s, int size) {
        List<String> out = new ArrayList<>();
        int i = 0;
        while (i < s.length()) {
            int end = Math.min(s.length(), i + size);
            if (end < s.length()) { int dot = s.lastIndexOf(". ", end); if (dot > i + size / 2) end = dot + 1; }
            String p = s.substring(i, end).trim();
            if (!p.isEmpty()) out.add(p);
            i = end;
        }
        return out;
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1324-1331 (ftsQuery)
    /** An FTS5 query from tokens: each token quoted (no operator injection), OR-joined, at most max of them. */
    static String ftsQuery(List<String> toks, int max) {
        StringBuilder b = new StringBuilder();
        java.util.Set<String> used = new java.util.LinkedHashSet<>();
        for (String t : toks) if (t.length() > 1 && used.size() < max) used.add(t);
        for (String t : used) { if (b.length() > 0) b.append(" OR "); b.append('"').append(t.replace("\"", "")).append('"'); }
        return b.toString();
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 792-799 (updateArm)
    private static double updateArm(String key, double reward) throws Exception {
        List<JSONObject> a = run("SELECT alpha, beta, n FROM arm WHERE key=?", new Object[] { key }, "#a", "#b", "#n");
        Kernel.Arm arm = a.isEmpty() ? new Kernel.Arm(LAMBDA) : new Kernel.Arm(a.get(0).getDouble("a"), a.get(0).getDouble("b"), LAMBDA);
        arm.update(reward);
        long n = a.isEmpty() ? 1 : (long) a.get(0).getDouble("n") + 1;
        run("INSERT OR REPLACE INTO arm (key, alpha, beta, n, at) VALUES (?,?,?,?,?)", new Object[] { key, arm.alpha, arm.beta, n, System.currentTimeMillis() });
        return arm.mean();
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 786-790 (armMean)
    private static double armMean(String key) throws Exception {
        List<JSONObject> a = run("SELECT alpha, beta FROM arm WHERE key=?", new Object[] { key }, "#a", "#b");
        if (a.isEmpty()) return 0.5;
        return a.get(0).getDouble("a") / (a.get(0).getDouble("a") + a.get(0).getDouble("b"));
    }
