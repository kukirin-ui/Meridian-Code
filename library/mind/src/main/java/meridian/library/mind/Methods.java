package meridian.library.mind;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The table of Core's Mind methods (MindApi keeps one): each name with its code and what it may change.
 *   read(name, m)            reads only: Survival Mode never blocks it
 *   write(name, m)           changes something outside the databases (a setting): Survival Mode gates it
 *   write(name, db, m)       reads and then changes that database (Split): it runs with that database's writer held, gated
 * Registering a name again replaces it whole, its kind too (a write registered again as a read is a read).
 * Plain Java, so the gate's rules are tested on the JVM; MindApi (Android) only names the method type.
 */
public final class Methods<M> {
    /** one method as registered: its code, the database whose writer it holds (null: none), whether Survival Mode gates it */
    public static final class Entry<M> {
        public final M code; public final String db; public final boolean write;
        Entry(M code, String db, boolean write) { this.code = code; this.db = db; this.write = write; }
    }

    private final Map<String, Entry<M>> table = new LinkedHashMap<>();

    public synchronized void read(String name, M m) { table.put(name, new Entry<>(m, null, false)); }
    public synchronized void write(String name, M m) { table.put(name, new Entry<>(m, null, true)); }
    public synchronized void write(String name, String db, M m) { Split.rank(db); table.put(name, new Entry<>(m, db, true)); }

    /** the method as registered, or null */
    public synchronized Entry<M> get(String name) { return table.get(name); }
    /** does Survival Mode gate this method (an unknown name is no write) */
    public synchronized boolean writeRequired(String name) { Entry<M> e = table.get(name); return e != null && e.write; }

    /** the size the storage gate counts: UTF-8 bytes, not Java's UTF-16 characters */
    public static int utf8Length(String text) { return text == null ? 0 : text.getBytes(StandardCharsets.UTF_8).length; }
}
