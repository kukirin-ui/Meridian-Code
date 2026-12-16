package meridian.library.mirror;

import java.util.List;
import java.util.Map;

import meridian.kernel.json.Json;

/**
 * Each mirror section holds as much as its share of the region allows, the most valuable rows first; the rest is one query
 * away (mind.query). A budget in bytes, never a count (Constitution C7): a phone with more knowledge mirrors more when it
 * fits. A store reads at most rows(budget) rows (no record is smaller than about 80 bytes of JSON), so a refresh never
 * loads a whole large library to keep a part of it.
 */
public final class Budget {
    private Budget() { }

    /** the share of each section, in bytes (MirrorLayout.SIZE is 48 MB of address space; RAM is used only for what is written) */
    public static final int CARDS = 6 << 20, FIXES = 8 << 20, LESSONS = 2 << 20, LEARNED = 6 << 20, DOCS = 1 << 20, ARMS = 1 << 20;

    /** the most rows a store reads for a section of this budget */
    public static int rows(int budget) { return Math.max(1, budget / 80); }

    /** the rows as one JSON array, filled until the next row would not fit */
    public static String fill(List<Map<String, Object>> rows, int budget) {
        StringBuilder b = new StringBuilder("["); int size = 2;
        for (Map<String, Object> r : rows) {
            String j = Json.json(r);
            int bytes = j.getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
            if (size + bytes + 1 > budget) break;
            if (b.length() > 1) b.append(',');
            b.append(j); size += bytes + 1;
        }
        return b.append(']').toString();
    }
}
