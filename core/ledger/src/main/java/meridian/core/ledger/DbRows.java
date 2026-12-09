package meridian.core.ledger;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import meridian.library.mind.Db;

/** The ledger's records in Core's Mind database (table trust, Ledger.SCHEMA), as the old Core kept them. */
public final class DbRows implements Ledger.Rows {
    private final Db db;
    public DbRows(Db db) { this.db = db; db.exec(Ledger.SCHEMA); }

    private static final String COLS = "SELECT seq, id, at, event, actor, subject, decision, reason, prev, digest FROM trust ";

    private static Ledger.Record rec(Map<String, Object> r) {
        return new Ledger.Record(((Number) r.get("seq")).longValue(), (String) r.get("id"), ((Number) r.get("at")).longValue(), (String) r.get("event"), (String) r.get("actor"),
            (String) r.get("subject"), (String) r.get("decision"), (String) r.get("reason"), (String) r.get("prev"), (String) r.get("digest"));
    }
    private static List<Ledger.Record> all(List<Map<String, Object>> rows) { List<Ledger.Record> o = new ArrayList<>(); for (Map<String, Object> r : rows) o.add(rec(r)); return o; }

    @Override public Ledger.Record last() { List<Map<String, Object>> r = db.rows(COLS + "ORDER BY seq DESC LIMIT 1"); return r.isEmpty() ? null : rec(r.get(0)); }
    @Override public Ledger.Record append(Ledger.Record r) {
        db.exec("INSERT INTO trust (id, at, event, actor, subject, decision, reason, prev, digest) VALUES (?,?,?,?,?,?,?,?,?)", r.id, r.at, r.event, r.actor, r.subject, r.decision, r.reason, r.prev, r.digest);
        return rec(db.rows(COLS + "WHERE id=?", r.id).get(0));
    }
    @Override public List<Ledger.Record> after(long after) { return all(db.rows(COLS + "WHERE seq>? ORDER BY seq", after)); }
    @Override public List<Ledger.Record> newest(int n) { return all(db.rows(COLS + "ORDER BY seq DESC LIMIT ?", (long) n)); }
}
