package meridian.bus.ports;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.zip.CRC32;

/**
 * The hall of mirrors' layout: one shared memory region Core writes and every family app maps read-only, so all of them see
 * the same hot knowledge at the same moment and nothing is copied into them. Core's writer (Writer) and the apps' reader
 * (index, section) are this one class, so the layout cannot differ between them.
 *
 * Layout (little-endian ints):
 *   0   magic    0x4D524433 ("MRD3")
 *   4   seq      even = stable, odd = Core is writing (a sequence lock)
 *   8   version  the mirror's version (what tlm.mind publishes)
 *   12  count    sections in the table
 *   16  table    16 entries of 32 bytes: {section number, offset, length, section version, CRC32 of the section's bytes}
 *   528 data     each section's UTF-8 JSON, one after the other
 * A reader reads seq, what it needs, then seq again: the same even number means it read one whole version. ARM cores may
 * reorder plain memory writes and another app reads from another core, so both sides put a full memory barrier between their
 * steps (a monitor enter/exit, which ART turns into one), and the reader checks each section's CRC32 before it trusts it.
 */
public final class MirrorLayout {
    private MirrorLayout() { }

    public static final int MAGIC = 0x4D524433, TABLE = 16, ENTRY = 32, DATA = 16 + TABLE * ENTRY, SIZE = 48 * 1024 * 1024;
    /** the sections, in table order: every app knows these names; a new one is appended, never renumbered */
    /** the service in Core that hands the region out (bound, transact GET_MIRROR with token DESC: int 1, the SharedMemory, the version) */
    public static final String SERVICE = "com.meridian.core.mirror.MindService", DESC = "com.meridian.core.mind.IMind";
    public static final int GET_MIRROR = 1;
    public static final String[] SECTIONS = { "cards", "fixes", "lessons", "learned", "docs", "arms", "trust", "care", "pack" };

    private static final Object FENCE = new Object();
    private static int fenceTick;
    /** a full memory barrier: ART emits one for a monitor enter and exit */
    static void fence() { synchronized (FENCE) { fenceTick++; } }

    /** Core's side: the region's read-write mapping and what it last wrote. */
    public static final class Writer {
        private final ByteBuffer rw;
        private int seq, version, bytes;
        private final int[] secVersion = new int[SECTIONS.length];
        private final String[] secContent = new String[SECTIONS.length];

        public Writer(ByteBuffer rw) {
            this.rw = rw.order(java.nio.ByteOrder.LITTLE_ENDIAN);
            rw.putInt(0, MAGIC); rw.putInt(4, 0); rw.putInt(8, 0); rw.putInt(12, 0);
        }

        /** A new version from the sections' JSON (a section left out keeps its text; one whose text did not change keeps its
         *  version). Returns the mirror's new version. */
        public synchronized int write(Map<String, String> next) {
            byte[][] data = new byte[SECTIONS.length][];
            String[] contents = new String[SECTIONS.length];
            long total = 0;
            for (int i = 0; i < SECTIONS.length; i++) {
                String s = next.get(SECTIONS[i]);
                if (s == null) s = secContent[i] == null ? "[]" : secContent[i];
                contents[i] = s; data[i] = s.getBytes(StandardCharsets.UTF_8); total += data[i].length;
            }
            if (DATA + total > rw.capacity()) throw new IllegalStateException("the mirror's sections do not fit: " + total + " bytes");
            int[] nv = new int[SECTIONS.length];
            for (int i = 0; i < SECTIONS.length; i++) nv[i] = secVersion[i] + (contents[i].equals(secContent[i]) ? 0 : 1);
            int v = version + 1;
            rw.putInt(4, ++seq);                         /* odd: writing */
            fence();
            int at = DATA;
            for (int i = 0; i < SECTIONS.length; i++) {
                int e = 16 + i * ENTRY;
                CRC32 crc = new CRC32(); crc.update(data[i], 0, data[i].length);
                rw.putInt(e, i); rw.putInt(e + 4, at); rw.putInt(e + 8, data[i].length); rw.putInt(e + 12, nv[i]); rw.putInt(e + 16, (int) crc.getValue());
                ByteBuffer view = rw.duplicate(); view.position(at); view.put(data[i]);
                at += data[i].length;
            }
            rw.putInt(12, SECTIONS.length);
            rw.putInt(8, v);
            fence();
            rw.putInt(4, ++seq);                         /* even: stable */
            fence();
            version = v; bytes = (int) total;
            System.arraycopy(nv, 0, secVersion, 0, nv.length); System.arraycopy(contents, 0, secContent, 0, contents.length);
            return v;
        }

        public synchronized int version() { return version; }
        public synchronized int bytes() { return bytes; }
        /** Core's own read of one section (Core's page is in Core's process) */
        public synchronized String section(String name) {
            for (int i = 0; i < SECTIONS.length; i++) if (SECTIONS[i].equals(name)) return secContent[i] == null ? "" : secContent[i];
            return "";
        }
        public synchronized boolean has(String name) { return section(name).length() > 2; }
    }

    /**
     * The table, {"version": v, "sections": {"cards": 3, ...}} (each section's own version), read under the sequence lock;
     * "" when the region is not a mirror or Core is writing for too long. A section this reader does not know yet (a newer
     * Core appended it) is skipped: an older app keeps working with a newer Core.
     */
    public static String index(ByteBuffer b) {
        for (int tries = 0; tries < 8; tries++) {
            int s1 = b.getInt(4);
            if ((s1 & 1) == 1) { Thread.yield(); continue; }
            fence();
            if (b.capacity() < DATA || b.getInt(0) != MAGIC) return "";
            int version = b.getInt(8), n = b.getInt(12);
            if (version < 0 || n < 0 || n > TABLE) return "";
            StringBuilder o = new StringBuilder("{\"version\":").append(version).append(",\"sections\":{");
            boolean[] seen = new boolean[TABLE];
            for (int i = 0; i < n; i++) {
                int e = 16 + i * ENTRY, id = b.getInt(e), sv = b.getInt(e + 12);
                if (id < 0 || id >= TABLE || seen[id] || sv < 0) return "";
                seen[id] = true;
                if (id >= SECTIONS.length) continue;
                if (o.charAt(o.length() - 1) != '{') o.append(',');
                o.append('"').append(SECTIONS[id]).append("\":").append(sv);
            }
            o.append("}}");
            fence();
            if (b.getInt(0) == MAGIC && b.getInt(4) == s1) return o.toString();
        }
        return "";
    }

    /** One section's JSON, read in place under the sequence lock and checked by its CRC32; "" when it is not there. */
    public static String section(ByteBuffer b, String name) {
        if (name == null) return "";
        for (int tries = 0; tries < 8; tries++) {
            int s1 = b.getInt(4);
            if ((s1 & 1) == 1) { Thread.yield(); continue; }
            fence();
            if (b.capacity() < DATA || b.getInt(0) != MAGIC) return "";
            int n = b.getInt(12), off = -1, len = 0, crc = 0;
            if (n < 0 || n > TABLE || b.getInt(8) < 0) return "";
            boolean[] seen = new boolean[TABLE];
            for (int i = 0; i < n; i++) {
                int e = 16 + i * ENTRY, id = b.getInt(e), o = b.getInt(e + 4), l = b.getInt(e + 8), sv = b.getInt(e + 12);
                if (id < 0 || id >= TABLE || seen[id] || sv < 0 || o < DATA || l < 0 || (long) o + (long) l > b.capacity()) return "";
                seen[id] = true;
                if (id < SECTIONS.length && SECTIONS[id].equals(name)) { off = o; len = l; crc = b.getInt(e + 16); }
            }
            if (off < DATA || len < 0 || (long) off + (long) len > b.capacity()) return "";
            byte[] p = new byte[len];
            ByteBuffer view = b.duplicate(); view.position(off); view.get(p);
            fence();
            if (b.getInt(0) != MAGIC || b.getInt(4) != s1) continue;
            CRC32 c = new CRC32(); c.update(p, 0, p.length);
            if ((int) c.getValue() == crc) return new String(p, StandardCharsets.UTF_8);
        }
        return "";
    }
}
