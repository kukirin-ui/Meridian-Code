package meridian.glegoo;

import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * One talk with Gemini, kept only in memory and only on this phone. It holds every step as it was, which services Gemini has
 * opened (three at most, or the tools would be too many to choose well from), and which of its calls still wait for an answer.
 */
public final class Talk {
    static final int OPEN = 3;
    private final List<Object> steps = new ArrayList<>();
    private final LinkedHashMap<String, List<Object>> open = new LinkedHashMap<>();
    private final Map<String, String[]> names = new LinkedHashMap<>();
    private final LinkedHashMap<String, String> waits = new LinkedHashMap<>();   // call id -> name
    private String model = ""; private Set<String> with = new LinkedHashSet<>();
    public volatile boolean mine;

    public synchronized void clear() { steps.clear(); open.clear(); names.clear(); waits.clear(); mine = false; }
    public synchronized int size() { return steps.size(); }

    public synchronized void said(List<Object> content, String model, Set<String> with, boolean mine) {
        for (String id : new ArrayList<>(waits.keySet())) answered(id, "The owner stopped this and wrote something new.", true);   // Gemini must get an answer to each of its calls
        this.model = model; this.with = with; this.mine = mine;
        steps.add(Gemini.said(content));
    }
    public synchronized void came(List<?> answer, List<?> calls) {
        steps.addAll(answer);
        for (Object c : calls) if (c instanceof Map) waits.put(String.valueOf(((Map<?, ?>) c).get("id")), String.valueOf(((Map<?, ?>) c).get("name")));
    }
    public synchronized void answered(String id, String text, boolean fault) { String n = waits.remove(id); if (n != null) steps.add(Gemini.result(id, n, text, fault)); }

    /** opens a service for Gemini; what Gemini is told of it */
    public synchronized String open(String service, List<?> tools) {
        List<Object> d = new ArrayList<>(); StringBuilder n = new StringBuilder();
        for (Object o : tools) { Map<?, ?> t = (Map<?, ?>) o; String f = Gemini.tool(service, String.valueOf(t.get("name"))); names.put(f, new String[] { service, String.valueOf(t.get("name")) }); d.add(Gemini.declare(service, t)); n.append(n.length() == 0 ? "" : ", ").append(f); }
        open.remove(service); open.put(service, d);
        String gone = ""; if (open.size() > OPEN) { gone = open.keySet().iterator().next(); open.remove(gone); }
        return "Open now: " + service + ". Its tools: " + n + "." + (gone.isEmpty() ? "" : " Closed again to make room: " + gone + ".");
    }
    public synchronized String[] tool(String name) { String[] t = names.get(name); return t != null && open.containsKey(t[0]) ? t : null; }

    public synchronized String question(List<String[]> services) {
        List<Object> t = new ArrayList<>(); for (List<Object> l : open.values()) t.addAll(l);
        return Gemini.talk(model, new ArrayList<>(steps), with, mine ? services : null, t, ZonedDateTime.now().format(DateTimeFormatter.ofPattern("EEEE, d MMMM yyyy, HH:mm VV", Locale.ENGLISH)));
    }
}
