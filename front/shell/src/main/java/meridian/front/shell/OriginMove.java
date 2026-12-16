package meridian.front.shell;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * The one-time move of what the pages stored under the old file:// origin (localStorage, IndexedDB) to the https asset
 * origin (AppAssets). The WebView keeps storage per origin, so the old page must read it out and the new page write it
 * in while file access is still on; only after the copy is verified may file access go off.
 * Sources: https://developer.android.com/develop/ui/views/layout/webapps/load-local-content (file access off, the
 * appassets origin); https://developer.android.com/privacy-and-security/risks/webview-unsafe-file-inclusion
 * <p>
 * Steps, each saved before the next begins, so a crash or a kill resumes where it stopped:
 * <ul>
 * <li>EXPORT: the old page sends every entry; a new export starts from an empty staging area.</li>
 * <li>IMPORT: every entry is staged (its SHA-256 is the manifest); the new page empties its own origin, writes them and
 *     reads everything back.</li>
 * <li>DONE: what the new origin holds is exactly the staged entries: each read back under the same key with the same
 *     hash, nothing more, and the read-back count is the count the page reported. The staging area is removed now.</li>
 * </ul>
 * An import is never resumed: once the app has run on file:// again (a failed move, or any new start), the user may have
 * changed what the old origin holds, so the staging is stale. abandon() and settled() go back to EXPORT and drop it,
 * and the next move exports afresh. Nothing is ever deleted from the old origin: a move that fails leaves the app on
 * file:// as before.
 */
public final class OriginMove {
    public enum Step { EXPORT, IMPORT, DONE }

    /** Where the step and the staged entries are kept (MoveDir on the phone). */
    public interface Staging {
        Step step();
        /** Saved before it returns: a crash afterwards resumes from s. */
        void step(Step s);
        void clear();
        void add(Entry e);
        int count();
        Entry get(int i);
    }

    /** One stored item: a localStorage item ("ls"), an IndexedDB database's schema ("idb-schema") or record ("idb"). */
    public static final class Entry {
        public static final Set<String> KINDS = Set.of("ls", "idb-schema", "idb");
        public final String kind, store, key, value;

        public Entry(String kind, String store, String key, String value) {
            if (kind == null || !KINDS.contains(kind)) throw new IllegalArgumentException("unknown entry kind " + kind);
            if (store == null || key == null || value == null) throw new IllegalArgumentException("an entry needs store, key and value");
            this.kind = kind; this.store = store; this.key = key; this.value = value;
        }

        /** Where the entry lives, without its value (each field length-prefixed, so no two entries share one). */
        public String identity() { return kind + '|' + store.length() + ':' + store + '|' + key.length() + ':' + key; }

        /** SHA-256 of the identity and the value, in hex. */
        public String hash() {
            try {
                MessageDigest d = MessageDigest.getInstance("SHA-256");
                String text = identity() + '|' + value.length() + ':' + value;
                /* Hash UTF-16 code units directly: UTF-8's default replacement would collide distinct lone surrogates. */
                for (int i = 0; i < text.length(); i++) {
                    char c = text.charAt(i);
                    d.update((byte) (c >>> 8));
                    d.update((byte) c);
                }
                byte[] h = d.digest();
                StringBuilder b = new StringBuilder(64);
                for (byte x : h) b.append(Character.forDigit((x >> 4) & 15, 16)).append(Character.forDigit(x & 15, 16));
                return b.toString();
            } catch (NoSuchAlgorithmException e) {
                throw new IllegalStateException("SHA-256 is part of every Java platform", e);
            }
        }

        /** The entry as a JSON array [kind, store, key, value] for the import page. */
        public String json() { return "[" + quote(kind) + "," + quote(store) + "," + quote(key) + "," + quote(value) + "]"; }

        static String quote(String s) {
            StringBuilder b = new StringBuilder(s.length() + 2).append('"');
            for (int i = 0; i < s.length(); i++) {
                char c = s.charAt(i);
                if (c == '"' || c == '\\') b.append('\\').append(c);
                else if (c < 0x20 || c == 0x2028 || c == 0x2029 || Character.isSurrogate(c)) b.append(String.format("\\u%04x", (int) c));
                else b.append(c);
            }
            return b.append('"').toString();
        }
    }

    /** What a verification found. */
    public static final class Result {
        public final boolean ok;
        public final int staged, readBack, missing, changed;

        Result(boolean ok, int staged, int readBack, int missing, int changed) {
            this.ok = ok; this.staged = staged; this.readBack = readBack; this.missing = missing; this.changed = changed;
        }

        @Override public String toString() {
            return (ok ? "verified" : "not verified") + ": " + staged + " staged, " + readBack + " read back, " + missing + " missing, " + changed + " changed";
        }
    }

    private final Staging staging;
    private boolean exporting;
    private Map<String, String> back;
    private int reads;

    public OriginMove(Staging staging) { this.staging = staging; }

    public synchronized Step step() { return staging.step(); }

    /**
     * The step for a new start of the app: DONE stays DONE (staged entries a crash left after DONE are removed); anything
     * else starts over at EXPORT with an empty staging area, because the old origin may have changed since it was staged.
     */
    public synchronized Step settled() {
        Step s = staging.step();
        if (s == Step.DONE) { if (staging.count() > 0) staging.clear(); return s; }
        abandon();
        return Step.EXPORT;
    }

    /** A move that will not finish this time: unless DONE, back to EXPORT with the staging dropped. Returns the step. */
    public synchronized Step abandon() {
        exporting = false;
        back = null;
        if (staging.step() == Step.DONE) return Step.DONE;
        staging.clear();
        staging.step(Step.EXPORT);
        return Step.EXPORT;
    }

    public synchronized void exportBegin() {
        need(Step.EXPORT);
        staging.clear();
        exporting = true;
    }

    public synchronized void exported(Entry e) {
        need(Step.EXPORT);
        if (!exporting) throw new IllegalStateException("the export has not begun");
        staging.add(e);
    }

    /** Ends the export: true (and IMPORT) when count entries arrived, each under its own identity; else starts over. */
    public synchronized boolean exportEnd(int count) {
        need(Step.EXPORT);
        if (!exporting) throw new IllegalStateException("the export has not begun");
        exporting = false;
        int n = staging.count();
        boolean ok = n == count;
        Set<String> seen = new HashSet<>();
        for (int i = 0; ok && i < n; i++) ok = seen.add(staging.get(i).identity());
        if (!ok) { staging.clear(); return false; }
        staging.step(Step.IMPORT);
        return true;
    }

    public synchronized int count() { need(Step.IMPORT); return staging.count(); }

    public synchronized Entry entry(int i) {
        need(Step.IMPORT);
        if (i < 0 || i >= staging.count()) throw new IndexOutOfBoundsException("no staged entry " + i);
        return staging.get(i);
    }

    public synchronized void checkBegin() {
        need(Step.IMPORT);
        back = new HashMap<>();
        reads = 0;
    }

    public synchronized void readBack(Entry e) {
        need(Step.IMPORT);
        if (back == null) throw new IllegalStateException("the read-back has not begun");
        back.put(e.identity(), e.hash());
        reads++;
    }

    /**
     * Compares what the new page read back with the staged entries: DONE only when count is the number of entries read
     * back, none came twice, nothing is there that was not staged, and every staged entry is there with the same hash.
     * Otherwise stays at IMPORT (the caller abandons). Once DONE is saved, removing the staging is best effort: a
     * failure there must not undo DONE, and settled() removes the rest at the next start.
     */
    public synchronized Result verify(int count) {
        need(Step.IMPORT);
        if (back == null) throw new IllegalStateException("the read-back has not begun");
        int n = staging.count(), missing = 0, changed = 0;
        for (int i = 0; i < n; i++) {
            Entry e = staging.get(i);
            String h = back.get(e.identity());
            if (h == null) missing++;
            else if (!h.equals(e.hash())) changed++;
        }
        boolean ok = reads == count && back.size() == reads && reads == n && missing == 0 && changed == 0;
        Result r = new Result(ok, n, reads, missing, changed);
        back = null;
        if (ok) {
            staging.step(Step.DONE);
            try { staging.clear(); } catch (RuntimeException leftForSettled) { java.util.logging.Logger.getLogger("front.shell").log(java.util.logging.Level.WARNING, "the staging stays until the next start (DONE is saved)", leftForSettled); /* Logger.warning records the failure; settled() removes the rest. https://docs.oracle.com/en/java/javase/17/docs/api/java.logging/java/util/logging/Logger.html#log(java.util.logging.Level,java.lang.String,java.lang.Throwable) */ }
        }
        return r;
    }

    private void need(Step s) {
        Step now = staging.step();
        if (now != s) throw new IllegalStateException("the move is at " + now + ", not " + s);
    }
}
