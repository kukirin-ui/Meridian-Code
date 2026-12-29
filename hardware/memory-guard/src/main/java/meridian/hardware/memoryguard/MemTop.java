package meridian.hardware.memoryguard;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Who held the memory: the biggest processes from Android's own list (`dumpsys meminfo`, read through Core's helper
 * when the memory guard leaves normal). Its "Total PSS by process" section is used, else "Total RSS by process" (newer
 * Androids print RSS first). Pure, so MemTopTest checks it without a phone.
 */
public final class MemTop {
    private MemTop() { }

    /** the helper command: only the per-process sections, at most 120 lines */
    public static final String CMD = "dumpsys meminfo 2>/dev/null | sed -n '/^Total [PR]SS by process:/,/^$/p' | head -120";

    public static final class Proc {
        public final String name; public final long mb; public final int pid;
        Proc(String name, long mb, int pid) { this.name = name; this.mb = mb; this.pid = pid; }
    }
    public static final class Top {
        public final String kind; public final List<Proc> procs;
        Top(String kind, List<Proc> procs) { this.kind = kind; this.procs = procs; }
    }

    /* "430,112K: name (pid 1", and as other phones write it: "768908 (  746037   22871 ) kB: name (pid 1", "430112 kB: name (pid 1" */
    private static final Pattern LINE = Pattern.compile("^\\s*([\\d,]+)(?:\\s*\\([\\d,\\s]+\\))?\\s*[kK]B?:\\s+(\\S+)\\s+\\(pid\\s+(\\d+)");

    /** the n biggest processes of the PSS section (else RSS); kind "" and no processes when nothing could be read */
    public static Top parse(String dump, int n) {
        Top pss = section(dump, "Total PSS by process:", "PSS", n);
        if (!pss.procs.isEmpty()) return pss;
        Top rss = section(dump, "Total RSS by process:", "RSS", n);
        return rss.procs.isEmpty() ? new Top("", Collections.<Proc>emptyList()) : rss;
    }

    private static Top section(String dump, String head, String kind, int n) {
        List<Proc> out = new ArrayList<>();
        if (dump == null || n <= 0) return new Top(kind, out);
        boolean in = false;
        for (String line : dump.split("\n")) {
            if (!in) { if (line.trim().startsWith(head)) in = true; continue; }
            if (line.trim().isEmpty()) break;
            Matcher m = LINE.matcher(line);
            if (!m.find()) continue;
            try {
                long kb = Long.parseLong(m.group(1).replace(",", ""));
                out.add(new Proc(m.group(2).length() > 80 ? m.group(2).substring(0, 80) : m.group(2), kb / 1024L, Integer.parseInt(m.group(3))));
            } catch (NumberFormatException ignored) { }
        }
        Collections.sort(out, (a, b) -> Long.compare(b.mb, a.mb));
        return new Top(kind, out.size() > n ? new ArrayList<>(out.subList(0, n)) : out);
    }
}
