// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Mirror.java, whole file (lines 1-123)
package com.meridian.core.mind;

import android.content.Context;
import android.os.SharedMemory;
import android.system.OsConstants;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * 3.0.00: the hall of mirrors. One shared memory region holds the one library's hot knowledge in sections; every family app
 * maps the same region read-only (MindService hands it out), so all of them see the same knowledge at the same moment and
 * nothing is copied into them. Each section has its own version: when a fix arrives, only "fixes" changes, and an app
 * re-reads only that section.
 *
 * Layout (little-endian ints):
 *   0   magic    0x4D524433 ("MRD3")
 *   4   seq      even = stable, odd = Core is writing (a sequence lock)
 *   8   version  the mirror's version (what tlm.mind publishes)
 *   12  count    sections in the table
 *   16  table    16 entries of 32 bytes: {section number, offset, length, section version, CRC32 of the section's bytes}
 *   528 data     each section's UTF-8 JSON, one after the other
 * A reader reads seq, what it needs, then seq again: the same even number means it read one whole version. Two more guards,
 * because ARM cores may reorder plain memory writes and another app reads this memory from another core: a full memory
 * barrier between the writer's steps and between the reader's steps (a monitor enter/exit, which ART turns into a barrier),
 * and the CRC32 of each section, which the reader checks before it trusts the bytes.
 *
 * Core keeps its one read-write mapping; the region's own protection is then set to read-only, so every copy handed to an app
 * can only be mapped for reading (only Core writes: the kernel enforces it).
 */
public final class Mirror {
    private Mirror() { }

    /* 3.0.00: 48 MB of address space (was 32): the knowledge pack is a section now; RAM is used only for what is written */
    public static final int MAGIC = 0x4D524433, TABLE = 16, ENTRY = 32, DATA = 16 + 16 * ENTRY, SIZE = 48 * 1024 * 1024;
    private static final Object FENCE = new Object();
    /** The sections, in table order. Every app knows these names; a new one is appended, never renumbered. */
    public static final String[] SECTIONS = { "cards", "fixes", "lessons", "learned", "docs", "arms", "trust", "care",
        /* 3.0.00: the knowledge pack (Core's asset hub/knowledge-pack.json): the one copy every app's engine reads */
        "pack" };

    private static SharedMemory mem;
    private static ByteBuffer rw;
    private static int seq, version, bytes;
    private static final int[] secVersion = new int[SECTIONS.length];
    private static final String[] secContent = new String[SECTIONS.length];
    private static String arms = "[]";

    static synchronized SharedMemory region() throws Exception {
        if (mem != null) return mem;
        SharedMemory m = SharedMemory.create("meridian-mind", SIZE);
        ByteBuffer b = m.mapReadWrite();
        b.order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(0, MAGIC); b.putInt(4, 0); b.putInt(8, 0); b.putInt(12, 0);
        if (!m.setProtect(OsConstants.PROT_READ)) throw new IllegalStateException("could not make the mirror read-only");
        mem = m; rw = b;
        return mem;
    }

    /**
     * Writes a new version from the sections' JSON (missing sections stay as they were). A section whose text did not change
     * keeps its version. Returns the mirror's new version.
     */
    static synchronized int write(Context c, Map<String, String> next) throws Exception {
        region();
        byte[][] data = new byte[SECTIONS.length][];
        String[] contents = new String[SECTIONS.length];
        int total = 0;
        for (int i = 0; i < SECTIONS.length; i++) {
            String s = next.get(SECTIONS[i]);
            if (s == null) s = secContent[i] == null ? "[]" : secContent[i];
            contents[i] = s;
            data[i] = s.getBytes(StandardCharsets.UTF_8);
            total += data[i].length;
        }
        if (DATA + total > SIZE) throw new IllegalStateException("the mirror's sections do not fit: " + total + " bytes");
        int[] nextSectionVersions = new int[SECTIONS.length];
        for (int i = 0; i < SECTIONS.length; i++) nextSectionVersions[i] = secVersion[i] + ((secContent[i] == null || !secContent[i].equals(contents[i])) ? 1 : 0);
        int v = version + 1;
        rw.putInt(4, ++seq);                         /* odd: writing */
        fence();
        int at = DATA;
        for (int i = 0; i < SECTIONS.length; i++) {
            int e = TABLE + i * ENTRY;
            java.util.zip.CRC32 crc = new java.util.zip.CRC32(); crc.update(data[i], 0, data[i].length);
            rw.putInt(e, i); rw.putInt(e + 4, at); rw.putInt(e + 8, data[i].length); rw.putInt(e + 12, nextSectionVersions[i]); rw.putInt(e + 16, (int) crc.getValue());
            rw.position(at); rw.put(data[i]); rw.position(0);
            at += data[i].length;
        }
        rw.putInt(12, SECTIONS.length);
        rw.putInt(8, v);
        fence();
        rw.putInt(4, ++seq);                         /* even: stable */
        fence();
        version = v; bytes = total;
        for (int i = 0; i < SECTIONS.length; i++) { secVersion[i] = nextSectionVersions[i]; secContent[i] = contents[i]; }
        String a = next.get("arms"); if (a != null) arms = a;
        return v;
    }

    /** A full memory barrier: ART emits one for a monitor enter and exit. */
    private static void fence() { synchronized (FENCE) { seq += 0; } }

    public static synchronized int version() { return version; }
    /** Core's own read of one section, for Core's page (the apps map the region; Core's page is in this process) */
    public static synchronized String section(String name) {
        for (int i = 0; i < SECTIONS.length; i++) if (SECTIONS[i].equals(name)) return secContent[i] == null ? "" : secContent[i];
        return "";
    }
    /** each section's version, the same JSON the apps' MeridianData.mirrorIndex gives */
    public static synchronized String index() {
        StringBuilder b = new StringBuilder("{\"version\":").append(version).append(",\"sections\":{");
        for (int i = 0; i < SECTIONS.length; i++) { if (i > 0) b.append(','); b.append('"').append(SECTIONS[i]).append("\":").append(secVersion[i]); }
        return b.append("}}").toString();
    }
    static synchronized boolean has(String name) { String s = section(name); return s.length() > 2; }
    public static synchronized int bytes() { return bytes; }
    /** Core's own read of the learners' arms (the Caretaker reads its own arms here, like every app reads the mirror). */
    public static synchronized String arms() { return arms; }
}
