package meridian.reach;

import java.util.ArrayList;
import java.util.List;

/** What Reach keeps on the phone. Every public method takes the one lock, so the single writer stays single. */
public final class Store {
    public static final class Outbox {
        public final long id; public final String op, payload; public final int attempts;
        public Outbox(long id, String op, String payload, int attempts) { this.id = id; this.op = op; this.payload = payload; this.attempts = attempts; }
    }
    public static final class JournalRow {
        public final long at; public final String caller, host, result; public final long up, down;
        public JournalRow(long at, String caller, String host, long up, long down, String result) {
            this.at = at; this.caller = caller; this.host = host; this.up = up; this.down = down; this.result = result;
        }
    }

    public static final int JOURNAL_KEEP = 10000;
    public static final int JOURNAL_DAYS = 90;
    private final Db db;
    private final Clock clock;
    private final Object lock = new Object();

    public Store(Db db, Clock clock) { this.db = db; this.clock = clock; }

    public void open() { synchronized (lock) { Schema.migrate(db); } }

    public String setting(String k) {
        synchronized (lock) { return settingLocked(k); }
    }
    public void setting(String k, String v) {
        synchronized (lock) { db.exec("INSERT OR REPLACE INTO setting(k,v) VALUES(?,?)", k, v); }
    }
    private String settingLocked(String k) {
        List<Object[]> rows = db.query("SELECT v FROM setting WHERE k=?", k);
        return rows.isEmpty() || rows.get(0)[0] == null ? null : String.valueOf(rows.get(0)[0]);
    }

    public boolean appNet() { synchronized (lock) { return !"0".equals(settingLocked("net.app")); } }
    public void appNet(boolean on) { setting("net.app", on ? "1" : "0"); }

    public boolean callerAllowed(String caller) {
        synchronized (lock) { return !"0".equals(settingLocked("allow." + caller)); }
    }
    public void callerAllowed(String caller, boolean on) { setting("allow." + caller, on ? "1" : "0"); }

    /** Missing row means ask. The owner has not said yes. */
    public String grant(String caller, String service) {
        synchronized (lock) {
            List<Object[]> rows = db.query("SELECT rule FROM grant_rule WHERE caller=? AND service_id=?", caller, service);
            return rows.isEmpty() ? "ask" : String.valueOf(rows.get(0)[0]);
        }
    }
    public void grant(String caller, String service, String rule) {
        if (!"never".equals(rule) && !"ask".equals(rule) && !"always".equals(rule))
            throw new IllegalArgumentException("A grant is never, ask, or always.");
        synchronized (lock) {
            db.exec("INSERT OR REPLACE INTO grant_rule(caller,service_id,rule,updated_at) VALUES(?,?,?,?)", caller, service, rule, Long.valueOf(clock.now()));
        }
    }

    public void journal(String caller, String host, long up, long down, String result) {
        writeJournal(caller, host, up, down, result, JOURNAL_KEEP, JOURNAL_DAYS * Name.DAY_MS);
    }

    /** keep and ageMs are the bound. The public journal() uses 10,000 lines or 90 days. */
    void writeJournal(String caller, String host, long up, long down, String result, int keep, long ageMs) {
        if (host.indexOf('/') >= 0 || host.indexOf('?') >= 0 || host.indexOf(' ') >= 0)
            throw new IllegalArgumentException("The journal keeps the host, not the address.");
        synchronized (lock) {
            db.exec("INSERT INTO journal(at,caller,host,up_bytes,down_bytes,result) VALUES(?,?,?,?,?,?)",
                Long.valueOf(clock.now()), caller, host, Long.valueOf(up), Long.valueOf(down), result);
            db.exec("DELETE FROM journal WHERE at < ?", Long.valueOf(clock.now() - ageMs));
            db.exec("DELETE FROM journal WHERE id NOT IN (SELECT id FROM journal ORDER BY id DESC LIMIT " + keep + ")");
        }
    }
    public List<JournalRow> journal() {
        synchronized (lock) {
            List<Object[]> rows = db.query("SELECT at,caller,host,up_bytes,down_bytes,result FROM journal ORDER BY id DESC LIMIT 20");
            List<JournalRow> out = new ArrayList<JournalRow>();
            for (int i = 0; i < rows.size(); i++) {
                Object[] r = rows.get(i);
                out.add(new JournalRow(num(r[0]), String.valueOf(r[1]), String.valueOf(r[2]), num(r[3]), num(r[4]), String.valueOf(r[5])));
            }
            return out;
        }
    }
    int journalCount() {
        synchronized (lock) { return (int) num(db.query("SELECT COUNT(*) FROM journal").get(0)[0]); }
    }
    public int clearJournal() {
        synchronized (lock) {
            int n = (int) num(db.query("SELECT COUNT(*) FROM journal").get(0)[0]);
            db.exec("DELETE FROM journal");
            return n;
        }
    }

    public long enqueue(String op, String payload) {
        synchronized (lock) {
            db.exec("INSERT INTO outbox(op,payload_ref,attempts,next_at,last_error,created_at) VALUES(?,?,0,?,NULL,?)",
                op, payload, Long.valueOf(clock.now()), Long.valueOf(clock.now()));
            return num(db.query("SELECT last_insert_rowid()").get(0)[0]);
        }
    }
    public boolean hasOp(String op) {
        synchronized (lock) { return num(db.query("SELECT COUNT(*) FROM outbox WHERE op=?", op).get(0)[0]) > 0; }
    }
    public List<Outbox> due(long now) {
        synchronized (lock) {
            List<Object[]> rows = db.query("SELECT id,op,payload_ref,attempts FROM outbox WHERE next_at<=? ORDER BY id", Long.valueOf(now));
            List<Outbox> out = new ArrayList<Outbox>();
            for (int i = 0; i < rows.size(); i++) {
                Object[] r = rows.get(i);
                out.add(new Outbox(num(r[0]), String.valueOf(r[1]), r[2] == null ? "" : String.valueOf(r[2]), (int) num(r[3])));
            }
            return out;
        }
    }
    public void sent(long id) { synchronized (lock) { db.exec("DELETE FROM outbox WHERE id=?", Long.valueOf(id)); } }
    public void fail(long id, String error, long nextAt) {
        synchronized (lock) {
            db.exec("UPDATE outbox SET attempts=attempts+1, last_error=?, next_at=? WHERE id=?", error, Long.valueOf(nextAt), Long.valueOf(id));
        }
    }
    public int queue() { synchronized (lock) { return (int) num(db.query("SELECT COUNT(*) FROM outbox").get(0)[0]); } }
    public int accounts() { synchronized (lock) { return (int) num(db.query("SELECT COUNT(*) FROM account").get(0)[0]); } }
    public String lastError() {
        synchronized (lock) {
            List<Object[]> rows = db.query("SELECT last_error FROM outbox WHERE last_error IS NOT NULL ORDER BY id DESC LIMIT 1");
            if (!rows.isEmpty() && rows.get(0)[0] != null) return String.valueOf(rows.get(0)[0]);
            String s = settingLocked("last_error");
            return s == null ? "" : s;
        }
    }

    public void remember(String port, String json) {
        synchronized (lock) {
            db.exec("INSERT OR REPLACE INTO setting(k,v) VALUES(?,?)", "port." + port, json);
            db.exec("INSERT OR REPLACE INTO setting(k,v) VALUES(?,?)", "port." + port + ".at", String.valueOf(clock.now()));
        }
    }
    public String remembered(String port) { return setting("port." + port); }
    public long rememberedAt(String port) {
        String s = setting("port." + port + ".at");
        return s == null ? 0 : Long.parseLong(s);
    }
    public boolean seenCore() { return "1".equals(setting("core.seen")); }
    public void markCoreSeen() { setting("core.seen", "1"); }

    public void putBlob(String hash, long bytes, long usedAt) {
        synchronized (lock) {
            db.exec("INSERT OR REPLACE INTO blob(hash,path,bytes,refs,used_at) VALUES(?,?,?,0,?)", hash, hash, Long.valueOf(bytes), Long.valueOf(usedAt));
        }
    }
    public void putItem(String service, String remote, String name, String state, String hash) {
        synchronized (lock) {
            db.exec("INSERT INTO item(service_id,remote_id,name,local_state,content_hash,seen_at) VALUES(?,?,?,?,?,?)",
                service, remote, name, state, hash, Long.valueOf(clock.now()));
            if (hash != null) db.exec("UPDATE blob SET refs=refs+1 WHERE hash=?", hash);
        }
    }
    public boolean blobExists(String hash) {
        synchronized (lock) { return !db.query("SELECT 1 FROM blob WHERE hash=?", hash).isEmpty(); }
    }
    /** Drops the least recently used blob that no pinned item names. Stops when nothing else may go. */
    public void evictTo(long limit) {
        synchronized (lock) {
            while (blobBytes() > limit) {
                List<Object[]> rows = db.query("SELECT hash FROM blob WHERE hash NOT IN (SELECT content_hash FROM item WHERE local_state='pinned' AND content_hash IS NOT NULL) ORDER BY used_at ASC LIMIT 1");
                if (rows.isEmpty()) return;
                String hash = String.valueOf(rows.get(0)[0]);
                db.exec("DELETE FROM item WHERE content_hash=? AND local_state<>'pinned'", hash);
                db.exec("DELETE FROM blob WHERE hash=?", hash);
            }
        }
    }
    private long blobBytes() { return num(db.query("SELECT COALESCE(SUM(bytes),0) FROM blob").get(0)[0]); }

    /** True when a check ran. At most once a day, and only while the phone is charging. */
    public boolean quickCheck(boolean charging) {
        synchronized (lock) {
            if (!charging) return false;
            String last = settingLocked("quick_check_at");
            long at = last == null ? 0 : Long.parseLong(last);
            if (clock.now() - at < Name.DAY_MS) return false;
            List<Object[]> rows = db.query("PRAGMA quick_check");
            String word = rows.isEmpty() || rows.get(0)[0] == null ? "" : String.valueOf(rows.get(0)[0]);
            if (!"ok".equals(word)) throw new IllegalStateException("The database failed its check: " + word);
            db.exec("INSERT OR REPLACE INTO setting(k,v) VALUES(?,?)", "quick_check_at", String.valueOf(clock.now()));
            return true;
        }
    }

    public int services() { synchronized (lock) { return (int) num(db.query("SELECT COUNT(*) FROM service").get(0)[0]); } }
    public int readyServices() { synchronized (lock) { return (int) num(db.query("SELECT COUNT(*) FROM service WHERE ready<>0").get(0)[0]); } }

    static long num(Object o) { return o == null ? 0 : ((Number) o).longValue(); }
}
