package meridian.bus.organism;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Core's knowledge of the whole system: every function (station) once, what it is, where it runs, what it needs and who
 * needs it. The table comes from the stations themselves (tools/gen/registry.py writes Organism.NODES), so a function is
 * declared in one place only and nothing here is kept by hand. When the network grows (another phone, another node),
 * its stations join this table the same way, and a function that exists once is reached, not copied.
 */
public final class Registry {
    /** one function of the system */
    public static final class Node {
        public final String id, name, kind, state, home, runs, repair, purpose, category, probe; public final int everyMin; public final List<String> depends;
        Node(String[] r) {
            id = r[0]; name = r[1]; kind = r[2]; state = r[3]; home = r[4]; runs = r[5]; everyMin = Integer.parseInt(r[6]); repair = r[7];
            depends = r[8].isEmpty() ? List.of() : List.of(r[8].split(",")); purpose = r[9]; category = r.length > 10 ? r[10] : ""; probe = r.length > 11 ? r[11] : "";
        }
        public boolean built() { return "built".equals(state); }
    }

    private final Map<String, Node> nodes = new LinkedHashMap<>();

    public Registry() { this(Organism.NODES); }
    Registry(String[][] rows) {
        for (String[] r : rows) if (nodes.put(r[0], new Node(r)) != null) throw new IllegalStateException("two functions are " + r[0]);
        for (Node n : nodes.values()) for (String d : n.depends) if (!nodes.containsKey(d)) throw new IllegalStateException(n.id + " needs " + d + ", which is no function");
    }

    public Node node(String id) { return nodes.get(id); }
    public List<Node> all() { return new ArrayList<>(nodes.values()); }
    /** the functions an area (module) holds, e.g. engine */
    public List<Node> area(String area) { List<Node> o = new ArrayList<>(); for (Node n : nodes.values()) if (n.id.startsWith(area + "/")) o.add(n); return o; }
    /** functions grouped under one system category */
    public List<Node> category(String category) { List<Node> o = new ArrayList<>(); for (Node n : nodes.values()) if (n.category.equals(category)) o.add(n); return o; }
    /** the functions that run in an app (core, chat, gaming, parallel, nullcloud) */
    public List<Node> home(String app) { List<Node> o = new ArrayList<>(); for (Node n : nodes.values()) if (n.home.equals(app)) o.add(n); return o; }
    /** who needs this function directly */
    public List<Node> usedBy(String id) { List<Node> o = new ArrayList<>(); for (Node n : nodes.values()) if (n.depends.contains(id)) o.add(n); return o; }
    /** everything this function needs, all the way down, each once, needs first */
    public List<Node> needs(String id) { List<Node> o = new ArrayList<>(); walk(id, o, new ArrayList<>()); o.remove(nodes.get(id)); return o; }
    private void walk(String id, List<Node> out, List<String> path) {
        Node n = nodes.get(id); if (n == null || out.contains(n)) return;
        if (path.contains(id)) throw new IllegalStateException("a loop: " + String.join(" -> ", path) + " -> " + id);
        path.add(id); for (String d : n.depends) walk(d, out, path); path.remove(path.size() - 1);
        out.add(n);
    }
    /** a function can run when it and everything it needs is built; else the first that is not */
    public String blockedBy(String id) {
        Node n = nodes.get(id); if (n == null) return id + " is no function";
        for (Node x : needs(id)) if (!x.built()) return x.id;
        return n.built() ? null : n.id;
    }
}
