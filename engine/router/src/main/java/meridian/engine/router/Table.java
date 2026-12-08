package meridian.engine.router;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import meridian.kernel.json.Json;

/**
 * The one table of model servers and jobs (docs/ports.json "models"; this station's conf/models.json). Read and checked
 * here with the old generator's rules (tools/genports.py), so a wrong table is refused when it is loaded, not when a job
 * meets it: a server's port, owner, keep (always, demand, manual) and idle minutes; a job is a seat (one port) or a chain
 * (ports in order), every port a declared server; a process is steps, each a job or a tool.
 */
public final class Table {
    public static final class Server {
        public final int port; public final String owner, name, what, keep; public final int idle;
        Server(int port, String owner, String name, String what, String keep, int idle) { this.port = port; this.owner = owner; this.name = name; this.what = what; this.keep = keep; this.idle = idle; }
    }
    public static final class Job {
        public final String name, kind, what; public final int[] ports;
        Job(String name, String kind, int[] ports, String what) { this.name = name; this.kind = kind; this.ports = ports; this.what = what; }
        public boolean chain() { return "chain".equals(kind); }
    }

    public final List<Server> servers; public final List<Job> jobs;

    private Table(List<Server> s, List<Job> j) { servers = Collections.unmodifiableList(s); jobs = Collections.unmodifiableList(j); }

    /** apps: the family's app names (a server's owner must be one) */
    @SuppressWarnings("unchecked")
    public static Table read(String json, Set<String> apps) {
        Object o = Json.parse(json);
        if (!(o instanceof Map)) throw new IllegalArgumentException("models: not an object");
        Map<String, Object> m = (Map<String, Object>) o;
        Map<String, Object> sv = new TreeMap<>(map(m.get("servers"), "servers")), jv = new TreeMap<>(map(m.get("jobs"), "jobs"));
        List<Server> servers = new ArrayList<>();
        for (Map.Entry<String, Object> e : sv.entrySet()) {
            String port = e.getKey(); Map<String, Object> v = map(e.getValue(), "server " + port);
            if (!port.matches("\\d+") || port.length() > 5 || Integer.parseInt(port) <= 1024 || Integer.parseInt(port) >= 65536) throw new IllegalArgumentException("models: bad server port " + port);
            String owner = str(v.get("owner")), keep = v.containsKey("keep") ? str(v.get("keep")) : "manual";
            if (!apps.contains(owner)) throw new IllegalArgumentException("models: server " + port + ": owner " + owner + " is not an app");
            Object idle = v.containsKey("idle") ? v.get("idle") : 0.0;
            if (!(keep.equals("always") || keep.equals("demand") || keep.equals("manual")) || !(idle instanceof Double) || (Double) idle != Math.rint((Double) idle) || (Double) idle < 0 || (Double) idle > 720)
                throw new IllegalArgumentException("models: server " + port + ": keep must be always, demand or manual and idle 0-720 minutes");
            servers.add(new Server(Integer.parseInt(port), owner, str(v.get("name")), str(v.get("what")), keep, ((Double) idle).intValue()));
        }
        List<Job> jobs = new ArrayList<>();
        for (Map.Entry<String, Object> e : jv.entrySet()) {
            String name = e.getKey(); Map<String, Object> v = map(e.getValue(), "job " + name);
            if (!name.matches("[a-z]{2,16}")) throw new IllegalArgumentException("models: bad job name " + name);
            String kind = str(v.get("kind"));
            if (!kind.equals("seat") && !kind.equals("chain")) throw new IllegalArgumentException("models: job " + name + ": kind must be seat or chain");
            List<Object> ps = v.get("ports") instanceof List ? (List<Object>) v.get("ports") : List.of();
            if (ps.isEmpty() || (kind.equals("seat") && ps.size() != 1)) throw new IllegalArgumentException("models: job " + name + ": a seat has one port, a chain at least one");
            int[] ports = new int[ps.size()];
            for (int i = 0; i < ports.length; i++) {
                ports[i] = ((Number) ps.get(i)).intValue();
                if (!sv.containsKey(String.valueOf(ports[i]))) throw new IllegalArgumentException("models: job " + name + ": port " + ports[i] + " is not a declared server");
            }
            jobs.add(new Job(name, kind, ports, str(v.get("what"))));
        }
        return new Table(servers, jobs);
    }

    public Job job(String name) { if (name == null) return null; for (Job j : jobs) if (j.name.equals(name)) return j; return null; }
    public Server server(int port) { for (Server s : servers) if (s.port == port) return s; return null; }
    /** the servers an app owns, in table order */
    public int[] portsOf(String owner) { List<Integer> l = new ArrayList<>(); for (Server s : servers) if (s.owner.equals(owner)) l.add(s.port); int[] o = new int[l.size()]; for (int i = 0; i < o.length; i++) o[i] = l.get(i); return o; }

    @SuppressWarnings("unchecked") static Map<String, Object> map(Object o, String what) { if (!(o instanceof Map)) throw new IllegalArgumentException("models: " + what + " is not an object"); return (Map<String, Object>) o; }
    static String str(Object o) { return o == null ? "" : String.valueOf(o); }
}
