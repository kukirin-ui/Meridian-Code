package meridian.reach;

import java.util.List;

/**
 * Reach's one database. Version 1 is the skeleton: accounts have no tokens, services are not ready,
 * and a pinned file's bytes are never the ones a full disk throws away.
 */
public final class Schema {
    public static final int VERSION = 1;
    private Schema() { }

    public static int version(Db db) {
        List<Object[]> rows = db.query("PRAGMA user_version");
        if (rows.isEmpty() || rows.get(0)[0] == null) return 0;
        return (int) ((Number) rows.get(0)[0]).longValue();
    }

    public static void migrate(Db db) {
        int v = version(db);
        if (v == 0) {
            db.tx(new Runnable() { public void run() { create(db); } });
            v = version(db);
        }
        if (v != VERSION) throw new IllegalStateException("Reach cannot open a database at version " + v + ".");
    }

    private static void create(Db db) {
        db.exec("CREATE TABLE account (id INTEGER PRIMARY KEY, service TEXT NOT NULL, label TEXT NOT NULL, subject TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE (service, subject))");
        db.exec("CREATE TABLE secret (account_id INTEGER PRIMARY KEY REFERENCES account(id) ON DELETE CASCADE, kind TEXT NOT NULL, cipher BLOB NOT NULL, updated_at INTEGER NOT NULL)");
        db.exec("CREATE TABLE service (id TEXT PRIMARY KEY, title TEXT NOT NULL, host TEXT, ready INTEGER NOT NULL)");
        db.exec("CREATE TABLE blob (hash TEXT PRIMARY KEY, path TEXT NOT NULL, bytes INTEGER NOT NULL, refs INTEGER NOT NULL, used_at INTEGER NOT NULL)");
        db.exec("CREATE TABLE item (id INTEGER PRIMARY KEY, service_id TEXT NOT NULL REFERENCES service(id), remote_id TEXT NOT NULL, parent TEXT, name TEXT NOT NULL, etag TEXT, version TEXT, size INTEGER, modified INTEGER, local_state TEXT NOT NULL, content_hash TEXT REFERENCES blob(hash), seen_at INTEGER NOT NULL, UNIQUE (service_id, remote_id))");
        db.exec("CREATE TABLE outbox (id INTEGER PRIMARY KEY, op TEXT NOT NULL, payload_ref TEXT, attempts INTEGER NOT NULL, next_at INTEGER NOT NULL, last_error TEXT, created_at INTEGER NOT NULL)");
        db.exec("CREATE TABLE grant_rule (caller TEXT NOT NULL, service_id TEXT NOT NULL, rule TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (caller, service_id))");
        db.exec("CREATE TABLE journal (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, caller TEXT NOT NULL, host TEXT NOT NULL, up_bytes INTEGER NOT NULL, down_bytes INTEGER NOT NULL, result TEXT NOT NULL)");
        db.exec("CREATE TABLE setting (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
        db.exec("CREATE TABLE ask_pending (id TEXT PRIMARY KEY, caller TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL, created_at INTEGER NOT NULL)");
        db.exec("CREATE INDEX journal_at ON journal(at)");
        db.exec("CREATE INDEX outbox_next ON outbox(next_at)");
        db.exec("CREATE INDEX item_parent ON item(service_id, parent)");
        String[][] services = {
            { "github", "GitHub" }, { "drive", "Google Drive" }, { "webdav", "WebDAV" }, { "s3", "S3" },
            { "postgrest", "PostgREST" }, { "sqlite", "SQLite" }, { "rest", "REST" }, { "graphql", "GraphQL" }
        };
        for (int i = 0; i < services.length; i++) db.exec("INSERT INTO service(id,title,host,ready) VALUES(?,?,NULL,0)", services[i][0], services[i][1]);
        db.exec("INSERT INTO setting(k,v) VALUES(?,?)", "cache_limit", String.valueOf(Name.CACHE_LIMIT));
        db.exec("INSERT INTO setting(k,v) VALUES(?,?)", "net.app", "1");
        db.exec("PRAGMA user_version=1");
    }
}
