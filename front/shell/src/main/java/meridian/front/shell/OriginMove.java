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
 * <li>IMPORT: every entry is staged (its SHA-256 is the manifest); the new page writes them and reads everything back.
 *     Writing is idempotent (the same keys get the same values), so a second try after a crash is safe.</li>
 * <li>DONE: every staged entry was read back under the same key with the same hash, and the read-back count is the
 *     count the page reported. The staging area is removed only now.</li>
 * </ul>
 * Nothing is ever deleted from the old origin: a move that fails leaves the app on file:// as before.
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
                byte[] h = d.digest((identity() + '|' + value.length() + ':' + value).getBytes(StandardCharsets.UTF_8));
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

    /** The current step; when DONE, removes staged entries a crash may have left between DONE and their removal. */
    public synchronized Step settled() {
        Step s = staging.step();
        if (s == Step.DONE && staging.count() > 0) staging.clear();
        return s;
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

    /** The old page could not read everything: what was staged is dropped, the next start exports again. */
    public synchronized void exportFailed() {
        exporting = false;
        if (staging.step() == Step.EXPORT) staging.clear();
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
     * back, none came twice, and every staged entry is there with the same hash. Otherwise stays at IMPORT (staging kept).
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
        boolean ok = reads == count && back.size() == reads && missing == 0 && changed == 0;
        Result r = new Result(ok, n, reads, missing, changed);
        back = null;
        if (ok) {
            staging.step(Step.DONE);
            staging.clear();
        }
        return r;
    }

    private void need(Step s) {
        Step now = staging.step();
        if (now != s) throw new IllegalStateException("the move is at " + now + ", not " + s);
    }
}
