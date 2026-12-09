// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1018-1037 (proof)
    /**
     * An app (or Core) proposes a consequential action with its proof. The Constitution decides: permitted, a proposal (parts
     * missing) or refused (autonomy suspended). Kept in "proof" and referenced from the Trust Ledger.
     */
    static JSONObject proof(Context ctx, JSONObject in, String caller) throws Exception {
        String action = clip(in.optString("action", ""), 64);
        if (!action.matches("[a-z]+(\\.[a-z-]+)+")) throw new IllegalArgumentException("action is a dotted name such as helper.apply");
        JSONObject p = in.optJSONObject("proof");
        if (p == null) p = new JSONObject();
        List<String> miss = Kernel.Proof.missing(Constitution.toMap(p));
        String why = Constitution.permit(ctx, caller, action, p);
        String decision = why == null ? "permitted" : miss.isEmpty() ? "refused" : "proposal";
        String id = "p-" + UUID.randomUUID().toString().substring(0, 18);
        run("INSERT INTO proof (id, at, actor, action, json, missing, decision, env) VALUES (?,?,?,?,?,?,?,?)",
            new Object[] { id, System.currentTimeMillis(), caller, action, p.toString(), String.join(",", miss), decision, envNow(ctx) });
        if (why == null) ledger("proof.permit", caller, action, "permitted", id + ": " + clip(p.optString("intent", ""), 300));
        JSONObject r = new JSONObject().put("ok", true).put("id", id).put("decision", decision).put("missing", new JSONArray(miss));
        if (why != null) r.put("why", why);
        return r;
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1039-1053 (verifyProof)
    /** After the action: the measured result against the proof's expectation. Only the proposer (or Core) verifies. */
    static JSONObject verifyProof(Context ctx, JSONObject in, String caller) throws Exception {
        String id = in.optString("id", "");
        List<JSONObject> p = run("SELECT actor, action, decision FROM proof WHERE id=?", new Object[] { id }, "actor", "action", "decision");
        if (p.isEmpty()) throw new IllegalArgumentException("no proof " + id);
        if (!caller.equals(p.get(0).getString("actor")) && !"core".equals(caller)) throw new IllegalArgumentException("only the proposer verifies its proof");
        if (!"permitted".equals(p.get(0).getString("decision"))) throw new IllegalArgumentException("this proof was not permitted; there is nothing to verify");
        boolean ok = in.optBoolean("ok", false);
        String result = clip(in.optString("result", ""), 1000);
        run("UPDATE proof SET verified=?, result=? WHERE id=?", new Object[] { ok ? 1L : 0L, result, id });
        ledger("proof.verify", caller, p.get(0).getString("action"), ok ? "verified" : "failed", id + ": " + clip(result, 300));
        double mean = updateArm(caller + ":proof:" + p.get(0).getString("action") + "|" + envNow(ctx), ok ? 1 : 0);
        queueMirror();
        return new JSONObject().put("ok", true).put("id", id).put("verified", ok).put("mean", round(mean));
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1055-1058 (coreProof)
    /** Core's own proof, the same gate: {id, decision, why?}. */
    public static JSONObject coreProof(Context ctx, String action, JSONObject proof) {
        try { return coreCall(ctx, "mind.proof", new JSONObject().put("action", action).put("proof", proof)); } catch (Throwable t) { return new JSONObject(); }
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1060-1062 (coreVerify)
    public static void coreVerify(Context ctx, String id, boolean ok, String result) {
        try { coreCall(ctx, "mind.verify", new JSONObject().put("id", id).put("ok", ok).put("result", result)); } catch (Throwable ignored) { }
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java lines 1068-1075 (envNow)
    /** This phone, this Android, this Core: "sdk=37;dev=SM-S942B;core=118". */
    public static String envNow(Context c) {
        if (env != null) return env;
        int core = 0;
        try { core = (int) c.getPackageManager().getPackageInfo(c.getPackageName(), 0).getLongVersionCode(); } catch (Throwable ignored) { }
        env = Kernel.Env.of(android.os.Build.VERSION.SDK_INT, android.os.Build.MODEL, core);
        return env;
    }
