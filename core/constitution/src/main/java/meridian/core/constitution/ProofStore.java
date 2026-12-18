package meridian.core.constitution;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

import meridian.kernel.json.Json;
import meridian.kernel.proof.Proof;
import meridian.kernel.db.Db;

/**
 * The Proof Engine (Constitution C4) in Core's Mind database (table proof, as the old Core had it): an action proposed with
 * its eight parts gets the Constitution's decision (permitted, a proposal with parts missing, refused); after the action
 * its proposer reports the measured result. What the caller records elsewhere (the ledger, the arm) comes back in the
 * answer. The old Core Mind.proof and Mind.verifyProof.
 */
public final class ProofStore {
    private final Db db; private final LongSupplier now; private final Supplier<String> ids;

    public ProofStore(Db db, LongSupplier now, Supplier<String> ids) {
        this.db = db; this.now = now; this.ids = ids;
        db.exec("CREATE TABLE IF NOT EXISTS proof (id TEXT PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, json TEXT NOT NULL,"
            + " missing TEXT NOT NULL, decision TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT -1, result TEXT NOT NULL DEFAULT '', env TEXT NOT NULL)");
    }

    static String clip(String s, int n) { return s == null ? "" : s.length() <= n ? s : s.substring(0, n); }

    /** {ok, id, decision, missing, why?} */
    @SuppressWarnings("unchecked")
    public Map<String, Object> propose(Constitution c, boolean suspended, String caller, Map<String, Object> in, String env) {
        String action = clip(in.get("action") instanceof String ? (String) in.get("action") : "", 64);
        if (!action.matches("[a-z]+(\\.[a-z-]+)+")) throw new IllegalArgumentException("action is a dotted name such as helper.apply");
        Map<String, Object> p = in.get("proof") instanceof Map ? (Map<String, Object>) in.get("proof") : new LinkedHashMap<>();
        List<String> miss = Proof.missing(p);
        Constitution.Verdict v = c.permit(suspended, action, p);
        String decision = v.permitted() ? "permitted" : "C4".equals(v.rule) && !miss.isEmpty() ? "proposal" : "refused";
        String id = "p-" + clip(ids.get(), 18);
        db.exec("INSERT INTO proof (id, at, actor, action, json, missing, decision, env) VALUES (?,?,?,?,?,?,?,?)", id, now.getAsLong(), caller, action, Json.json(p), String.join(",", miss), decision, env);
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("ok", true); r.put("id", id); r.put("decision", decision); r.put("missing", new ArrayList<Object>(miss));
        if (!v.permitted()) { r.put("why", v.why); r.put("rule", v.rule); }
        r.put("action", action); r.put("intent", clip(p.get("intent") instanceof String ? (String) p.get("intent") : "", 300));
        return r;
    }

    /** {ok, id, verified, action}; only the proposer (or Core) verifies, and only a permitted proof */
    public Map<String, Object> verify(String caller, Map<String, Object> in) {
        String id = in.get("id") instanceof String ? (String) in.get("id") : "";
        List<Map<String, Object>> p = db.rows("SELECT actor, action, decision FROM proof WHERE id=?", id);
        if (p.isEmpty()) throw new IllegalArgumentException("no proof " + id);
        if (!caller.equals(p.get(0).get("actor")) && !"core".equals(caller)) throw new IllegalArgumentException("only the proposer verifies its proof");
        if (!"permitted".equals(p.get(0).get("decision"))) throw new IllegalArgumentException("this proof was not permitted; there is nothing to verify");
        boolean ok = Boolean.TRUE.equals(in.get("ok"));
        String result = clip(in.get("result") instanceof String ? (String) in.get("result") : "", 1000);
        db.exec("UPDATE proof SET verified=?, result=? WHERE id=?", ok ? 1L : 0L, result, id);
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("ok", true); r.put("id", id); r.put("verified", ok); r.put("action", p.get(0).get("action")); r.put("result", result);
        return r;
    }
}
