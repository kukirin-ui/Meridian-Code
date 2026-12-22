package meridian.engine.router;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import meridian.kernel.json.Json;

/**
 * The one table of model servers and jobs. Not kept anywhere as a list: assemble() builds it from each port's own folder
 * (ports/PORT/conf/port.json: role, owner, keep, idle; ports/PORT/conf/preset.env: the role it runs) and the router's
 * conf/jobs.json (which job goes to which ports). Checked with the old generator's rules (tools/gen/genports.py), so a wrong
 * table is refused when it is loaded, not when a job meets it: a server's port, owner, keep (always, demand, manual) and
 * idle minutes; a job is a seat (one port) or a chain (ports in order), every port a declared server of the job's role
 * (chat unless the job says embedding or rerank); a process is steps, each a job or a tool.
 * read(json) takes the same table as one JSON object (the old docs/ports.json "models" form).
 */
public final class Table {
    public static final class Server {
        public final int port; public final String owner, name, what, keep, role; public final int idle;
        Server(int port, String owner, String name, String what, String keep, int idle, String role) { this.port = port; this.owner = owner; this.name = name; this.what = what; this.keep = keep; this.idle = idle; this.role = role; }
    }
    public static final class Job {
        public final String name, kind, what, role; public final int[] ports;
        /** the kind of results that say how good a model is at this job: its own name, or another kind that is the same work */
        public final String measure;
        Job(String name, String kind, int[] ports, String what, String role, String measure) { this.name = name; this.kind = kind; this.ports = ports; this.what = what; this.role = role; this.measure = measure; }
        public boolean chain() { return "chain".equals(kind); }
    }

    public final List<Server> servers; public final List<Job> jobs;
    /** 12 hex of everything a route depends on: a decision made on another version is stale */
    public final String version;

    private Table(List<Server> s, List<Job> j) {
        servers = Collections.unmodifiableList(s); jobs = Collections.unmodifiableList(j);
        StringBuilder b = new StringBuilder();
        for (Server x : s) b.append(x.port).append('|').append(x.role).append('|').append(x.owner).append('|').append(x.keep).append('|').append(x.idle).append('\n');
        for (Job x : j) b.append(x.name).append('|').append(x.kind).append('|').append(x.role).append('|').append(java.util.Arrays.toString(x.ports)).append('\n');
        version = sha(b.toString()).substring(0, 12);
    }
    static String sha(String t) {
        try { StringBuilder h = new StringBuilder(); for (byte x : java.security.MessageDigest.getInstance("SHA-256").digest(t.getBytes(java.nio.charset.StandardCharsets.UTF_8))) h.append(String.format("%02x", x)); return h.toString(); }
        catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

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
            String role = v.containsKey("role") ? str(v.get("role")) : "chat";
            if (!ROLES.contains(role)) throw new IllegalArgumentException("models: server " + port + ": role must be chat, embedding, rerank or search");
            servers.add(new Server(Integer.parseInt(port), owner, str(v.get("name")), str(v.get("what")), keep, ((Double) idle).intValue(), role));
        }
        List<Job> jobs = new ArrayList<>();
        for (Map.Entry<String, Object> e : jv.entrySet()) {
            String name = e.getKey(); Map<String, Object> v = map(e.getValue(), "job " + name);
            if (!name.matches("[a-z]{2,16}")) throw new IllegalArgumentException("models: bad job name " + name);
            String kind = str(v.get("kind"));
            if (!kind.equals("seat") && !kind.equals("chain")) throw new IllegalArgumentException("models: job " + name + ": kind must be seat or chain");
            List<Object> ps = v.get("ports") instanceof List ? (List<Object>) v.get("ports") : List.of();
            if (ps.isEmpty() || (kind.equals("seat") && ps.size() != 1)) throw new IllegalArgumentException("models: job " + name + ": a seat has one port, a chain at least one");
            String role = v.containsKey("role") ? str(v.get("role")) : "chat";
            if (!ROLES.contains(role)) throw new IllegalArgumentException("models: job " + name + ": role must be chat, embedding, rerank or search");
            int[] ports = new int[ps.size()];
            for (int i = 0; i < ports.length; i++) {
                ports[i] = ((Number) ps.get(i)).intValue();
                if (!sv.containsKey(String.valueOf(ports[i]))) throw new IllegalArgumentException("models: job " + name + ": port " + ports[i] + " is not a declared server");
                String has = "chat"; for (Server x : servers) if (x.port == ports[i]) has = x.role;
                if (!has.equals(role)) throw new IllegalArgumentException("models: job " + name + " (" + role + ") sent to port " + ports[i] + ", a " + has + " port");
            }
            String measure = v.containsKey("measure") ? str(v.get("measure")) : name;
            if (!measure.matches("[a-z]{2,16}")) throw new IllegalArgumentException("models: job " + name + ": bad measure " + measure);
            jobs.add(new Job(name, kind, ports, str(v.get("what")), role, measure));
        }
        return new Table(servers, jobs);
    }

    static final Set<String> ROLES = Set.of("chat", "embedding", "rerank", "search");

    /**
     * The table from where it lives. ports: each port's conf/port.json text; roles: the ROLE each port's preset.env runs
     * (a port without a preset is left out); jobs: the router's conf/jobs.json. A port.json whose port is not its folder's,
     * or whose role is not its preset's, is refused.
     */
    @SuppressWarnings("unchecked")
    public static Table assemble(Map<Integer, String> ports, Map<Integer, String> roles, String jobs, Set<String> apps) {
        Map<String, Object> sv = new TreeMap<>();
        for (Map.Entry<Integer, String> e : new TreeMap<>(ports).entrySet()) {
            int port = e.getKey(); Map<String, Object> v = map(Json.parse(e.getValue()), "port " + port + "'s port.json");
            if (!(v.get("port") instanceof Double) || ((Double) v.get("port")).intValue() != port) throw new IllegalArgumentException("models: ports/" + port + "/conf/port.json names port " + v.get("port"));
            String preset = roles.get(port);
            String declared = str(v.get("role"));
            if (preset == null) {
                if (!"search".equals(declared)) continue;   /* a llama port without its preset runs nothing; the search index is not a llama server */
            } else if (!preset.equals(declared)) throw new IllegalArgumentException("models: port " + port + ": port.json says " + v.get("role") + ", its preset runs " + preset);
            sv.put(String.valueOf(port), v);
        }
        Map<String, Object> j = map(Json.parse(jobs), "jobs.json");
        return read(Json.json(Map.of("servers", sv, "jobs", map(j.get("jobs"), "jobs"))), apps);
    }

    /** assemble() from a checkout: ports/PORT/conf/{port.json,preset.env} under portsDir, and jobs.json */
    public static Table fromDir(java.nio.file.Path portsDir, java.nio.file.Path jobs, Set<String> apps) throws java.io.IOException {
        Map<Integer, String> p = new TreeMap<>(), r = new TreeMap<>();
        try (java.util.stream.Stream<java.nio.file.Path> s = java.nio.file.Files.list(portsDir)) {
            for (java.nio.file.Path d : (Iterable<java.nio.file.Path>) s::iterator) {
                java.nio.file.Path pj = d.resolve("conf/port.json"), pr = d.resolve("conf/preset.env");
                if (!d.getFileName().toString().matches("\\d+") || !java.nio.file.Files.exists(pj)) continue;
                int port = Integer.parseInt(d.getFileName().toString());
                p.put(port, java.nio.file.Files.readString(pj));
                if (java.nio.file.Files.exists(pr)) for (String l : java.nio.file.Files.readAllLines(pr)) if (l.startsWith("ROLE='") && l.endsWith("'")) r.put(port, l.substring(6, l.length() - 1));
            }
        }
        return assemble(p, r, java.nio.file.Files.readString(jobs), apps);
    }

    public Job job(String name) { if (name == null) return null; for (Job j : jobs) if (j.name.equals(name)) return j; return null; }
    public Server server(int port) { for (Server s : servers) if (s.port == port) return s; return null; }
    /** the port of the first server with this role (chat is the lowest numbered seat), or -1 */
    public int byRole(String role) { if (role == null) return -1; for (Server s : servers) if (role.equals(s.role)) return s.port; return -1; }
    /** the servers an app owns, in table order */
    public int[] portsOf(String owner) { List<Integer> l = new ArrayList<>(); for (Server s : servers) if (s.owner.equals(owner)) l.add(s.port); int[] o = new int[l.size()]; for (int i = 0; i < o.length; i++) o[i] = l.get(i); return o; }

    @SuppressWarnings("unchecked") static Map<String, Object> map(Object o, String what) { if (!(o instanceof Map)) throw new IllegalArgumentException("models: " + what + " is not an object"); return (Map<String, Object>) o; }
    static String str(Object o) { return o == null ? "" : String.valueOf(o); }
}
