// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 803-807 (coreRecord)
    /** One evidence record, chained to the previous one. Never edited or deleted: a correction is a new record. */
    /** 3.0.15: one Core-actor ledger record from outside this package (the renderer recovery in com.meridian.hub). */
    public static void coreRecord(Context c, String event, String subject, String decision, String reason) throws Exception {
        synchronized (Mind.class) { db(c); ledger(event, "core", subject, decision, clip(reason, 200)); }
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 809-820 (ledger)
    static void ledger(String event, String actor, String subject, String decision, String reason) throws Exception {
        List<JSONObject> last = run("SELECT digest FROM trust ORDER BY seq DESC LIMIT 1", null, "d");
        String prev = last.isEmpty() ? "" : last.get(0).getString("d");
        String id = UUID.randomUUID().toString();
        long at = System.currentTimeMillis();
        /* 3.0.00: shortened first, then sealed. Until now the seal was made of the whole text and the record kept the shortened
           text, so every record with a long subject or reason could never be checked again (Survival Mode: RECOVERY). */
        event = clip(event, 64); actor = clip(actor, 32); subject = clip(subject, 200); decision = clip(decision, 64); reason = clip(reason, 400);
        String digest = sha256(canonical(id, at, event, actor, subject, decision, reason, prev));
        run("INSERT INTO trust (id, at, event, actor, subject, decision, reason, prev, digest) VALUES (?,?,?,?,?,?,?,?,?)",
            new Object[] { id, at, event, actor, subject, decision, reason, prev, digest });
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 822-830 (recordOk)
    /** One record against the chain: 1 sealed and right; 0 written before 3.0.00 with a field shortened after its seal (its link
     *  is right, its words cannot be checked); -1 broken (the link or the seal is wrong). */
    static int recordOk(JSONObject r, String prev) throws Exception {
        if (!prev.equals(r.getString("prev"))) return -1;
        String want = sha256(canonical(r.getString("id"), Long.parseLong(r.getString("at")), r.getString("event"), r.getString("actor"),
            r.getString("subject"), r.getString("decision"), r.getString("reason"), r.getString("prev")));
        if (want.equals(r.getString("digest"))) return 1;
        return shortened(r) ? 0 : -1;
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 831-835 (shortened)
    /** a field exactly at the length the old code cut it to: the record was shortened after it was sealed */
    static boolean shortened(JSONObject r) {
        return r.optString("event").length() == 64 || r.optString("actor").length() == 32 || r.optString("subject").length() == 200
            || r.optString("decision").length() == 64 || r.optString("reason").length() == 400;
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 837-839 (canonical)
    static String canonical(String id, long at, String event, String actor, String subject, String decision, String reason, String prev) {
        return new JSONArray().put(1).put(id).put(at).put(event).put(actor).put(subject).put(decision).put(reason).put(prev).toString();
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 841-851 (verify)
    static JSONObject verify() throws Exception {
        String prev = ""; int checked = 0, shortenedN = 0; boolean ok = true; String failed = "";
        for (JSONObject r : run("SELECT id, at, event, actor, subject, decision, reason, prev, digest FROM trust ORDER BY seq",
                null, "id", "at", "event", "actor", "subject", "decision", "reason", "prev", "digest")) {
            int k = recordOk(r, prev);
            if (k < 0) { ok = false; failed = r.getString("id"); break; }
            if (k == 0) shortenedN++;
            prev = r.getString("digest"); checked++;
        }
        return new JSONObject().put("ok", ok).put("checked", checked).put("head", prev).put("failed", failed).put("shortened", shortenedN);
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 853-858 (trust)
    static JSONObject trust(int limit) throws Exception {
        JSONArray recent = new JSONArray();
        for (JSONObject r : run("SELECT at, event, actor, subject, decision, reason, digest FROM trust ORDER BY seq DESC LIMIT ?",
                new Object[] { (long) Math.max(1, Math.min(100, limit)) }, "at", "event", "actor", "subject", "decision", "reason", "digest")) recent.put(r);
        return new JSONObject().put("ok", true).put("verify", verify()).put("recent", recent);
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1083-1095 (verifyNew)
    /** Checks only the records written since the last check (cheap, every publish). The whole chain: verify(), in the rest window. */
    static boolean verifyNew(Context c) throws Exception {
        synchronized (Mind.class) {
            db(c);
            if (!chainOk) return false;
            for (JSONObject r : run("SELECT seq, id, at, event, actor, subject, decision, reason, prev, digest FROM trust WHERE seq > ? ORDER BY seq",
                    new Object[] { verifiedSeq }, "%seq", "id", "at", "event", "actor", "subject", "decision", "reason", "prev", "digest")) {
                if (recordOk(r, verifiedHead) < 0) { chainOk = false; return false; }
                verifiedSeq = r.getLong("seq"); verifiedHead = r.getString("digest");
            }
            return true;
        }
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1097-1106 (resetVerified)
    /** After a whole-chain check: start the incremental check from its result. */
    static void resetVerified(boolean ok) {
        synchronized (Mind.class) {
            chainOk = ok;
            try {
                List<JSONObject> r = run("SELECT seq, digest FROM trust ORDER BY seq DESC LIMIT 1", null, "%seq", "digest");
                verifiedSeq = ok && !r.isEmpty() ? r.get(0).getLong("seq") : 0; verifiedHead = ok && !r.isEmpty() ? r.get(0).getString("digest") : "";
            } catch (Throwable t) { chainOk = false; }
        }
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1108-1108 (chainHead)
    static String chainHead() { return verifiedHead; }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1109-1109 (chainOk)
    static boolean chainOk() { return chainOk; }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1350-1357 (sha256)
    static String sha256(String s) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder(64);
            for (byte x : h) b.append(String.format(Locale.ROOT, "%02x", x & 0xff));
            return b.toString();
        } catch (Exception e) { throw new IllegalStateException("SHA-256 unavailable", e); }
    }

// found: clean-meridian@499baaa apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1347-1347 (clip)
    static String clip(String s, int n) { return s == null ? "" : s.length() <= n ? s : s.substring(0, n); }
