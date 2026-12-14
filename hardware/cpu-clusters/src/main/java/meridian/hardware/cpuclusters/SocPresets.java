package meridian.hardware.cpuclusters;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import meridian.kernel.json.Json;

/**
 * The per-SoC device facts (conf/soc-presets.json): the one place for what was measured or published for a SoC
 * (DUPLICATES.md C4). The page reads the same file (web/soc-presets.js, written by tools/gen/gensoc.py); this is Java's read.
 */
public final class SocPresets {
    private SocPresets() { }

    /** one SoC: its id, name and the raw entry (fields are [value, how] pairs, build and preset are objects) */
    public static final class Soc {
        public final String id, name; public final Pattern match; public final Map<String, Object> entry;
        Soc(String id, String name, Pattern match, Map<String, Object> entry) { this.id = id; this.name = name; this.match = match; this.entry = entry; }
        /** a field's value ("3" for threads: ["3", "src:alen_s26"]), or null */
        public String value(String field) { Object o = entry.get(field); return o instanceof List && !((List<?>) o).isEmpty() ? String.valueOf(((List<?>) o).get(0)) : null; }
    }

    @SuppressWarnings("unchecked")
    public static List<Soc> of(String json) {
        List<Soc> out = new ArrayList<>();
        for (Object o : (List<Object>) ((Map<String, Object>) Json.parse(json)).get("list")) {
            Map<String, Object> e = (Map<String, Object>) o;
            out.add(new Soc(String.valueOf(e.get("id")), String.valueOf(e.get("name")), Pattern.compile(String.valueOf(e.get("match"))), e));
        }
        return out;
    }

    /** the first SoC whose match finds itself in the phone's "ro.soc.model ro.hardware ro.board.platform | GPU name" (any case) */
    public static Soc match(List<Soc> list, String haystack) {
        String h = haystack == null ? "" : haystack.toLowerCase(java.util.Locale.ROOT);
        for (Soc s : list) if (s.match.matcher(h).find()) return s;
        return null;
    }
}
