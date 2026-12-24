package meridian.engine.router;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.GZIPInputStream;
import meridian.kernel.json.Json;
import org.junit.Test;

/** The old ModelGateTest and ModelGateRouteTest (Core 3.0.30), on the old table (src/test/resources/old-models.json, the facts they were written for); and the old code's answers. */
public final class RouterTest {
    static final Set<String> APPS = Set.of("core", "chat", "gaming", "parallel", "nullcloud");
    static final Table T = table();
    static final Router R = new Router(T);
    static final String V1 = "/v1/chat/completions";
    static Table table() { try { return Table.read(Files.readString(Paths.get("src/test/resources/old-models.json")), APPS); } catch (Exception e) { throw new IllegalStateException(e); } }

    

    @Test
    public void otherAppsAreHeldOnChatPortsOnly() {
        assertEquals(8080, R.heldPort("nullcloud", "http://127.0.0.1:8080" + V1, null));
        assertEquals(8081, R.heldPort("parallel", "http://localhost:8081" + V1, null));
        assertEquals(8082, R.heldPort("gaming", "http://127.0.0.1:8082" + V1, null));
        assertEquals(0, R.heldPort("nullcloud", "http://127.0.0.1:8087" + V1, null));   // NullCloud's own server
        assertEquals(0, R.heldPort("nullcloud", "https://api.example.com" + V1, null));
        assertEquals(0, R.heldPort("nullcloud", "http://127.0.0.1:8080@evil.example" + V1, null));
    }

    @Test
    public void chatsOwnJobsAreNeverHeld() {
        assertEquals(0, R.heldPort("chat", "http://127.0.0.1:8080" + V1, null));
        assertEquals(0, R.heldPort("chat", "http://127.0.0.1:8082" + V1, null));
    }

    @Test
    public void chatPortsComeFromTheEngineRecordToo() {
        String env = "{\"seq\":4,\"at\":1,\"from\":\"chat\",\"data\":{\"url\":\"http://127.0.0.1:8090/v1\",\"name\":\"x\",\"helper\":{\"url\":\"http://127.0.0.1:8081/v1\"},\"judge\":{\"url\":\"http://127.0.0.1:8095/v1\"}}}";
        int[] base = R.chatPorts;
        assertArrayEquals(base, R.chatPorts(null));
        assertArrayEquals(base, R.chatPorts("not json"));
        assertArrayEquals(base, R.chatPorts("{\"url\":\"http://127.0.0.1:8087/v1\",\"name\":\"n\"}"));   // never NullCloud's port
        int[] more = new int[base.length + 2];
        System.arraycopy(base, 0, more, 0, base.length);
        more[base.length] = 8090; more[base.length + 1] = 8095;
        assertArrayEquals(more, R.chatPorts(env));
        assertEquals(8090, R.heldPort("nullcloud", "http://127.0.0.1:8090" + V1, R.chatPorts(env)));
    }

    @Test
    public void busyFromSlotsOrHealth() {
        assertTrue(Router.busy(200, "[{\"id\":0,\"is_processing\":true}]", 0));
        assertFalse(Router.busy(200, "[{\"id\":0,\"is_processing\":false},{\"id\":1,\"is_processing\":false}]", 0));
        assertTrue(Router.busy(200, "[{\"id\":0,\"is_processing\":false},{\"id\":1,\"is_processing\":true}]", 0));
        assertTrue(Router.busy(501, "{\"error\":\"slots disabled\"}", 503));
        assertFalse(Router.busy(501, "", 200));
        assertFalse(Router.busy(0, "", 0));   // no server: not busy, the job fails on its own as before
        assertTrue(Router.busy(200, "[{\"id\":0,\"is_processing\": true,\"params\":{\"n_predict\":-1,\"samp", 0));   // cut at the read limit
    }

    @Test
    public void heldJobSteps() {
        assertEquals(Router.Step.GO, Router.next(false, false, false, false, 0));
        assertEquals(Router.Step.WAIT, Router.next(true, false, false, false, 1000));
        assertEquals(Router.Step.GO, Router.next(true, true, false, false, 1000));   // Allow now
        assertEquals(Router.Step.DENIED, Router.next(true, false, true, false, 1000));
        assertEquals(Router.Step.CANCELLED, Router.next(true, true, false, true, 1000));
        assertEquals(Router.Step.TIMEOUT, Router.next(true, false, false, false, Router.MAX_WAIT_MS));
    }

    /** a phone whose servers answer as the map says; a port not in the map is down */
    private static Router.Probe phone(final Map<Integer, Router.Health> m) {
        return new Router.Probe() { public Router.Health look(int port) { Router.Health h = m.get(port); return h == null ? Router.Health.DOWN : h; } };
    }
    private static Map<Integer, Router.Health> up(int... ports) {
        Map<Integer, Router.Health> m = new HashMap<>();
        for (int p : ports) m.put(p, Router.Health.UP);
        return m;
    }

    @Test
    public void theTableComesFromPortsJson() {
        assertNotNull(T.job("fix"));
        assertEquals(8081, T.job("fix").ports[0]);   // 3.0.33 Seat 2, the worker, first; then Seat 1
        assertTrue(T.job("chat").chain());            // Seat 1, else Seat 2 (the backup)
        assertEquals(8081, T.job("chat").ports[1]);
        assertEquals(8081, T.job("helper").ports[0]);
        assertEquals(8082, T.job("judge").ports[0]);
        assertTrue(T.job("read").chain());
        assertEquals(4, T.job("write").ports.length);
        assertEquals(8083, T.job("write").ports[3]);   // NullCloud's own model is last
        assertNull(T.job("anything"));
        int owned = 0; for (Table.Server s : T.servers) if ("chat".equals(s.owner)) owned++;
        assertEquals(owned, R.chatPorts.length);           // every chat-owned server in the recorded old table
    }

    @Test
    public void anUnknownJobGetsNoModel() {
        Router.Route r = R.resolve("guess", "parallel", true, phone(up(8080)), new Breaker(), 0);
        assertTrue(r.none());
        assertTrue(r.why.contains("unknown job"));
    }

    @Test
    public void aSeatUsesOnlyItsServer() {
        Router.Route r = R.resolve("judge", "parallel", true, phone(up(8080, 8082)), new Breaker(), 0);
        assertEquals(8082, r.port);
        assertFalse(r.hold);
        /* the judge's server is down: no model, never another server (the Fixer's ladder keeps its seats) */
        r = R.resolve("judge", "parallel", true, phone(up(8080, 8081)), new Breaker(), 0);
        assertTrue(r.none());
        assertTrue(r.why.contains("8082"));
    }

    @Test
    public void aBusySeatHoldsAnotherAppButNotChat() {
        Map<Integer, Router.Health> m = up(8080);
        m.put(8081, Router.Health.BUSY);
        Router.Route r = R.resolve("classify", "parallel", true, phone(m), new Breaker(), 0);
        assertEquals(8081, r.port);
        assertTrue(r.hold);
        r = R.resolve("classify", "chat", true, phone(m), new Breaker(), 0);
        assertEquals(8081, r.port);
        assertFalse(r.hold);
        /* an app Core could not confirm is never treated as Chat */
        r = R.resolve("classify", "chat", false, phone(m), new Breaker(), 0);
        assertTrue(r.hold);
    }

    @Test
    public void seatTwoIsSeatOnesBackup() {
        /* 3.0.33 Chat's answers: Seat 1 busy or down, Seat 2 answers; the Fixer's line 1: Seat 2 first, Seat 1 when it is busy */
        Map<Integer, Router.Health> m = up(8081);
        m.put(8080, Router.Health.BUSY);
        assertEquals(8081, R.resolve("chat", "chat", true, phone(m), new Breaker(), 0).port);
        assertEquals(8081, R.resolve("chat", "chat", true, phone(up(8081)), new Breaker(), 0).port);
        assertEquals(8080, R.resolve("chat", "chat", true, phone(up(8080, 8081)), new Breaker(), 0).port);
        Map<Integer, Router.Health> w = up(8080);
        w.put(8081, Router.Health.BUSY);
        assertEquals(8080, R.resolve("fix", "parallel", true, phone(w), new Breaker(), 0).port);
        assertEquals(8081, R.resolve("fix", "parallel", true, phone(up(8080, 8081)), new Breaker(), 0).port);
    }

    @Test
    public void aChainTakesTheFirstFreeServerInOrder() {
        Map<Integer, Router.Health> m = up(8081, 8082, 8083);
        m.put(8080, Router.Health.BUSY);
        Router.Route r = R.resolve("write", "nullcloud", true, phone(m), new Breaker(), 0);
        assertEquals(8081, r.port);
        assertEquals("8080 busy", r.tried.get(0));
        m.put(8081, Router.Health.LOADING);
        m.remove(8082);
        r = R.resolve("read", "nullcloud", true, phone(m), new Breaker(), 0);
        assertEquals(8083, r.port);
        r = R.resolve("read", "nullcloud", true, phone(new HashMap<>()), new Breaker(), 0);
        assertTrue(r.none());
        assertTrue(r.why.contains("without one"));
        assertEquals(4, r.tried.size());
    }

    @Test
    public void aFailedServerIsSkippedThenTestedOnce() {
        Breaker b = new Breaker();
        b.fail(8080, 1000);
        Router.Route r = R.resolve("aurora", "core", true, phone(up(8080, 8081)), b, 2000);
        assertEquals(8081, r.port);
        assertTrue(r.tried.get(0).startsWith("8080 failed"));
        /* after the cool-down one request may test it; a second one meanwhile is told it is being tested */
        long later = 1000 + Breaker.COOL_MS + 1;
        assertNull(b.blocked(8080, later));
        assertEquals("being tested", b.blocked(8080, later));
        b.ok(8080);
        assertNull(b.blocked(8080, later));
    }

    @Test
    public void aSkippedServerIsNotLeftInTheTest() {
        Breaker b = new Breaker();
        b.fail(8080, 0);
        Map<Integer, Router.Health> m = up(8081);
        m.put(8080, Router.Health.BUSY);
        long later = Breaker.COOL_MS + 1;
        Router.Route r = R.resolve("read", "nullcloud", true, phone(m), b, later);
        assertEquals(8081, r.port);
        assertNull(b.blocked(8080, later));   // busy, not failed: free to be tested by the next request
    }

    @Test
    public void aSeatIsLookedAtEveryTime() {
        Breaker b = new Breaker();
        assertTrue(R.resolve("helper", "parallel", true, phone(up(8080)), b, 0).none());
        /* the Fixer loaded line 2 right after: the next request gets it, no cool-down for a seat */
        assertEquals(8081, R.resolve("helper", "parallel", true, phone(up(8080, 8081)), b, 10).port);
        assertNull(b.blocked(8081, 10));
    }

    @Test
    public void downServersOpenTheBreaker() {
        Breaker b = new Breaker();
        R.resolve("read", "nullcloud", true, phone(up(8083)), b, 0);
        assertNotNull(b.blocked(8080, 10));
        assertNotNull(b.blocked(8081, 10));
        assertNull(b.blocked(8083, 10));
    }

    @Test
    public void afterAFailureTheChainMovesOn() {
        List<String> tried = new ArrayList<>();
        assertEquals(8082, R.after("write", 8081, phone(up(8080, 8082)), new Breaker(), 0, tried));
        assertEquals(0, R.after("fix", 8080, phone(up(8081)), new Breaker(), 0, tried));   // a seat never moves
        assertEquals(0, R.after("write", 8083, phone(up(8080)), new Breaker(), 0, tried));
    }

    @Test
    public void whatCountsAsAFailure() {
        assertTrue(Router.failover(0, "ConnectException: refused", ""));
        assertFalse(Router.failover(0, "", ""));
        assertTrue(Router.failover(503, "", ""));
        assertTrue(Router.failover(400, "", "{\"error\":{\"message\":\"the request exceeds the available context size\"}}"));
        assertFalse(Router.failover(400, "", "{\"error\":\"bad json\"}"));
        assertFalse(Router.failover(200, "", "{}"));
    }

    @Test
    public void healthFromLlamaServer() {
        assertEquals(Router.Health.DOWN, Router.health(0, "", 0, ""));
        assertEquals(Router.Health.LOADING, Router.health(503, "{\"error\":{\"message\":\"Loading model\"}}", 0, ""));
        assertEquals(Router.Health.BUSY, Router.health(503, "{\"status\":\"no slot available\"}", 0, ""));
        assertEquals(Router.Health.BUSY, Router.health(200, "{\"status\":\"ok\"}", 200, "[{\"id\":0,\"is_processing\":true}]"));
        assertEquals(Router.Health.UP, Router.health(200, "{\"status\":\"ok\"}", 200, "[{\"id\":0,\"is_processing\":false}]"));
        assertEquals(Router.Health.UP, Router.health(200, "{\"status\":\"ok\"}", 501, ""));
        assertEquals(Router.Health.DOWN, Router.health(500, "{\"status\":\"error\"}", 0, ""));
        assertEquals(Router.Health.BUSY, Router.health(200, "{\"status\":\"ok\"}", 0, ""));   // /slots too slow: working, not down
    }

    @Test
    public void onlyAPathCanBeGiven() {
        assertTrue(Router.safePath("/v1/chat/completions"));
        assertTrue(Router.safePath("/lora-adapters"));
        assertFalse(Router.safePath("v1/chat"));
        assertFalse(Router.safePath("//evil.example/x"));
        assertFalse(Router.safePath("/x@evil.example"));
        assertFalse(Router.safePath("/a b"));
        assertFalse(Router.safePath("/x\\y"));
        assertFalse(Router.safePath(null));
    }

    /* ---------------------------------------------------------------- new */

    /** the table as it is: assembled from ports/PORT/conf and conf/jobs.json, the owner's roster of 2026-12-08 */
    static Table now() { try { return Table.fromDir(Paths.get("../../ports"), Paths.get("conf/jobs.json"), APPS); } catch (Exception e) { throw new IllegalStateException(e); } }

    @Test
    public void theTableIsThePortsFoldersAndTheJobs() {
        Table t = now();
        assertEquals(8, t.servers.size());
        int lit = 8087;   /* LiteRT-LM (BUILD litert): a chat port Core owns, started on demand, last in the writing and reading chains. Aurora stops at 8083. */
        assertEquals("litert", t.server(lit).name); assertEquals("chat", t.server(lit).role); assertEquals("demand", t.server(lit).keep);
        int embed = t.byRole("embedding"), rerank = t.byRole("rerank"), search = t.byRole("search"), chat = t.byRole("chat");
        assertTrue(embed > 0 && rerank > 0 && search > 0 && chat > 0);
        assertEquals("embedding", t.server(embed).name);
        assertEquals("core", t.server(embed).owner);
        assertEquals("always", t.server(embed).keep);
        assertEquals("reranker", t.server(rerank).name);
        assertEquals("demand", t.server(rerank).keep);
        assertEquals("search", t.server(search).name);
        assertEquals("always", t.server(search).keep);
        assertEquals("main", t.server(chat).name);
        assertEquals(embed, t.job("embed").ports[0]);
        assertEquals(rerank, t.job("rerank").ports[0]);
        assertEquals(chat, t.job("chat").ports[0]);
        assertEquals(2, t.job("chat").ports.length);
        assertEquals(t.job("chat").ports[1], t.job("fix").ports[0]);
        assertEquals(t.job("chat").ports[0], t.job("fix").ports[1]);
        /* the Fixer's line 2 is the main model (the MoE) when line 1's small patches failed: 8080 first, Seat 2 as the fallback */
        assertTrue(t.job("helper").chain());
        assertEquals(t.job("chat").ports[0], t.job("helper").ports[0]);
        assertEquals(t.job("chat").ports[1], t.job("helper").ports[1]);
        /* Aurora asks 8080, then 8081, then 8082, then 8083 only while that server is up. 8087 is not in her chain. */
        assertEquals(4, t.job("aurora").ports.length);
        assertEquals(8080, t.job("aurora").ports[0]);
        assertEquals(8081, t.job("aurora").ports[1]);
        assertEquals(8082, t.job("aurora").ports[2]);
        assertEquals(8083, t.job("aurora").ports[3]);
        assertEquals(lit, t.job("read").ports[t.job("read").ports.length - 1]);
        assertEquals(lit, t.job("write").ports[t.job("write").ports.length - 1]);
        int reranks = 0; for (Table.Server s : t.servers) if ("rerank".equals(s.role)) reranks++;
        assertEquals(1, reranks);
        assertNotNull(t.server(search));
    }

    @Test
    public void oneDecisionForEveryJobAndOnlyAGrantCarriesAPort() {
        Router r = new Router(now()); Breaker br = new Breaker();
        Decision d = Decision.of(r, "q1", "chat", "chat", true, p -> Router.Health.UP, br, 0);
        assertEquals(Decision.Status.GRANTED, d.status); assertEquals(8080, d.port); assertFalse(d.fallback); assertEquals("PRIMARY", d.reason);
        assertTrue(d.usable(r.table));
        d = Decision.of(r, "q2", "chat", "chat", true, p -> p == 8080 ? Router.Health.DOWN : Router.Health.UP, new Breaker(), 0);
        assertEquals(8081, d.port); assertTrue(d.fallback); assertEquals("FALLBACK", d.reason); assertTrue(d.why, d.why.contains("8080 down"));
        d = Decision.of(r, "q3", "judge", "parallel", true, p -> Router.Health.BUSY, new Breaker(), 0);
        assertEquals(Decision.Status.WAIT, d.status); assertFalse(d.usable(r.table));
        d = Decision.of(r, "q4", "embed", "core", true, p -> Router.Health.DOWN, new Breaker(), 0);
        assertEquals(Decision.Status.UNAVAILABLE, d.status); assertEquals(0, d.port); assertFalse(d.json().contains("\"port\""));
        d = Decision.of(r, "q5", "draw", "chat", true, p -> Router.Health.UP, new Breaker(), 0);
        assertEquals(Decision.Status.DENIED, d.status); assertEquals("UNKNOWN_JOB", d.reason);
        assertEquals("the same request, table and state: the same decision",
            Decision.of(r, "q6", "fix", "chat", true, p -> Router.Health.UP, new Breaker(), 0).json(), Decision.of(r, "q6", "fix", "chat", true, p -> Router.Health.UP, new Breaker(), 0).json());
    }

    @SuppressWarnings("unchecked")
    @Test
    public void aDecisionOnAnotherTableIsStale() throws Exception {
        Router r = new Router(now());
        Decision d = Decision.of(r, "q1", "chat", "chat", true, p -> Router.Health.UP, new Breaker(), 0);
        Map<String, Object> j = (Map<String, Object>) Json.parse(Files.readString(Paths.get("conf/jobs.json")));
        ((Map<String, Object>) ((Map<String, Object>) j.get("jobs")).get("chat")).put("ports", List.of(8081.0, 8080.0));
        String jobs = Json.json(j);
        java.nio.file.Path t = Files.createTempFile("jobs", ".json"); Files.writeString(t, jobs);
        Table changed = Table.fromDir(Paths.get("../../ports"), t, APPS);
        assertNotEquals(r.table.version, changed.version); assertFalse(d.usable(changed));
    }

    @Test
    public void aJobGoesOnlyToPortsOfItsRole() {
        String port = "{\"port\":9104,\"role\":\"embedding\",\"owner\":\"core\",\"keep\":\"always\",\"idle\":0}";
        String chat = "{\"port\":9100,\"role\":\"chat\",\"owner\":\"chat\",\"keep\":\"demand\",\"idle\":0}";
        String search = "{\"port\":9106,\"role\":\"search\",\"owner\":\"core\",\"keep\":\"always\",\"idle\":0}";
        Map<Integer, String> ports = Map.of(9104, port, 9100, chat); Map<Integer, String> roles = Map.of(9104, "embedding", 9100, "chat");
        assertEquals(1, Table.assemble(ports, roles, "{\"jobs\":{\"embed\":{\"kind\":\"seat\",\"ports\":[9104],\"role\":\"embedding\"}}}", APPS).jobs.size());
        for (String jobs : new String[] {
                "{\"jobs\":{\"chat\":{\"kind\":\"chain\",\"ports\":[9100,9104]}}}",                       // a chat job on the embedding port
                "{\"jobs\":{\"embed\":{\"kind\":\"seat\",\"ports\":[9100],\"role\":\"embedding\"}}}",  // an embedding job on a chat port
                "{\"jobs\":{\"x\":{\"kind\":\"seat\",\"ports\":[9104],\"role\":\"vision\"}}}" })
            try { Table.assemble(ports, roles, jobs, APPS); fail(jobs); } catch (IllegalArgumentException expected) { assertTrue(expected.getMessage().startsWith("models: ")); }
        try { Table.assemble(ports, Map.of(9104, "rerank", 9100, "chat"), "{\"jobs\":{}}", APPS); fail("port.json and preset disagree"); } catch (IllegalArgumentException expected) { assertTrue(expected.getMessage().contains("its preset runs rerank")); }
        try { Table.assemble(Map.of(9105, port), Map.of(9105, "embedding"), "{\"jobs\":{}}", APPS); fail("a port.json in another port's folder"); } catch (IllegalArgumentException expected) { assertTrue(expected.getMessage().contains("names port 9104")); }
        assertEquals("a port without a preset runs nothing and is no server", 1, Table.assemble(ports, Map.of(9100, "chat"), "{\"jobs\":{}}", APPS).servers.size());
        assertNotNull("the search index is a server even with no llama preset", Table.assemble(Map.of(9106, search, 9100, chat), Map.of(9100, "chat"), "{\"jobs\":{}}", APPS).server(9106));
    }

    @Test
    public void aWrongTableIsRefusedWhenRead() {
        String ok = "{\"servers\":{\"8080\":{\"owner\":\"chat\",\"keep\":\"demand\",\"idle\":0}},\"jobs\":{\"chat\":{\"kind\":\"seat\",\"ports\":[8080]}}}";
        assertEquals(1, Table.read(ok, APPS).jobs.size());
        for (String[] bad : new String[][] {
                { "\"8080\":{\"owner\":\"chat\"", "\"80\":{\"owner\":\"chat\"" },          // a port below 1025
                { "\"owner\":\"chat\"", "\"owner\":\"nobody\"" },                             // the owner is no app
                { "\"keep\":\"demand\"", "\"keep\":\"sometimes\"" },
                { "\"idle\":0", "\"idle\":721" }, { "\"idle\":0", "\"idle\":1.5" },
                { "\"kind\":\"seat\"", "\"kind\":\"pool\"" },
                { "[8080]", "[8080,8080]" },                                                      // a seat has one port
                { "[8080]", "[8081]" },                                                           // not a declared server
                { "[8080]", "[]" }, { "\"chat\":{\"kind\"", "\"Chat\":{\"kind\"" } }) {
            try { Table.read(ok.replace(bad[0], bad[1]), APPS); fail(bad[1]); } catch (IllegalArgumentException expected) { assertTrue(expected.getMessage().startsWith("models: ")); }
        }
    }

    @SuppressWarnings("unchecked")
    @Test
    public void sameAsOld() throws Exception {
        Map<String, Object> g;
        try (InputStream in = new GZIPInputStream(getClass().getResourceAsStream("/golden-router.json.gz"))) { g = (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        assertEquals(ints((List<Object>) g.get("chatPorts")), list(R.chatPorts));
        for (Object o : (List<Object>) g.get("urls")) {
            Map<String, Object> u = (Map<String, Object>) o; String url = (String) u.get("url");
            assertEquals(url, num(u.get("port")), Router.loopbackPort(url));
            assertEquals((String) u.get("path"), u.get("safe"), Router.safePath((String) u.get("path")));
            assertEquals(url, num(u.get("held")), R.heldPort((String) u.get("app"), url, null));
        }
        for (Object o : (List<Object>) g.get("engines")) {
            Map<String, Object> e = (Map<String, Object>) o;
            assertEquals(String.valueOf(e.get("in")), ints((List<Object>) e.get("ports")), list(R.chatPorts((String) e.get("in"))));
        }
        for (Object o : (List<Object>) g.get("reads")) {
            Map<String, Object> x = (Map<String, Object>) o; int hc = num(x.get("hc")), sc = num(x.get("sc")); String hb = (String) x.get("hb"), sb = (String) x.get("sb");
            assertEquals(x.get("busy"), Router.busy(sc, sb, hc));
            assertEquals(x.get("health"), Router.health(hc, hb, sc, sb).name());
            assertEquals(x.get("failover"), Router.failover(hc, (String) x.get("err"), (String) x.get("fb")));
        }
        for (Object o : (List<Object>) g.get("steps")) {
            Map<String, Object> x = (Map<String, Object>) o; List<Object> b = (List<Object>) x.get("b"); long w = ((Double) x.get("w")).longValue();
            assertEquals(x.get("five"), Router.next((Boolean) b.get(0), (Boolean) b.get(2), (Boolean) b.get(3), (Boolean) b.get(4), w).name());
            assertEquals(x.get("six"), Router.next((Boolean) b.get(0), (Boolean) b.get(1), (Boolean) b.get(2), (Boolean) b.get(3), (Boolean) b.get(4), w).name());
        }
        int calls = 0;
        for (Object run : (List<Object>) g.get("runs")) {
            Breaker br = new Breaker();
            for (Object o : (List<Object>) run) {
                Map<String, Object> c = (Map<String, Object>) o; long now = ((Double) c.get("now")).longValue(); String op = (String) c.get("op"), job = (String) c.get("job");
                Map<String, Object> hs = (Map<String, Object>) c.get("health");
                Router.Probe probe = hs == null ? null : port -> hs.containsKey(String.valueOf(port)) ? Router.Health.valueOf((String) hs.get(String.valueOf(port))) : Router.Health.DOWN;
                String at = "call " + calls;
                if (op.equals("resolve")) {
                    Router.Route rt = R.resolve(job, (String) c.get("app"), (Boolean) c.get("verified"), probe, (Boolean) c.get("nobreaker") ? null : br, now);
                    assertEquals(at, num(c.get("port")), rt.port); assertEquals(at, c.get("hold"), rt.hold); 
                    /* the recorded answer names docs/ports.json, a file that is gone: the message now names the one that is read */
                    assertEquals(at, String.valueOf(c.get("why")).replace("(docs/ports.json models)", "(engine/router/conf/jobs.json)"), String.valueOf(rt.why));
                    assertEquals(at, c.get("tried"), new ArrayList<Object>(rt.tried)); assertEquals(at, c.get("rjob"), rt.job);
                } else if (op.equals("after")) {
                    List<String> tried = new ArrayList<>();
                    assertEquals(at, num(c.get("port")), R.after(job, num(c.get("from")), probe, br, now, tried));
                    assertEquals(at, c.get("tried"), new ArrayList<Object>(tried));
                } else if (op.equals("ok")) br.ok(num(c.get("from")));
                else br.fail(num(c.get("from")), now);
                calls++;
            }
        }
        assertTrue(calls > 3000);
        int[] ports = recordedPorts();
        List<Object> roles = (List<Object>) g.get("roles");
        for (int i = 0; i < ports.length; i++) assertEquals(roles.get(i), R.role(ports[i]));
    }
    static int num(Object o) { return ((Double) o).intValue(); }
    /** the port vector the recorded golden was generated with (golden/Golden.java), not retyped here */
    static int[] recordedPorts() throws Exception {
        String src = Files.readString(Paths.get("golden/Golden.java"));
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("int\\[\\] PORTS = \\{([^}]*)}").matcher(src);
        if (!m.find()) throw new AssertionError("PORTS");
        String[] p = m.group(1).split(",");
        int[] o = new int[p.length];
        for (int i = 0; i < p.length; i++) o[i] = Integer.parseInt(p[i].trim());
        return o;
    }
    static List<Integer> ints(List<Object> l) { List<Integer> o = new ArrayList<>(); for (Object x : l) o.add(num(x)); return o; }
    static List<Integer> list(int[] a) { List<Integer> o = new ArrayList<>(); for (int x : a) o.add(x); return o; }

    /**
     * C1: Chat asks Core where its answer goes (WorkService "route", which is this resolve), builds the request for that
     * port's model and sends it there. When Seat 1 then refuses the connection, asking again gives Seat 2: the probe sees
     * 8080 down and the breaker keeps it skipped for its cool-down, so a third ask does not try 8080 again.
     */
    @Test public void aRouteAfterADeadSeat1IsSeat2() {
        Breaker b = new Breaker();
        java.util.Map<Integer, Router.Health> m = new java.util.HashMap<>();
        m.put(8080, Router.Health.UP); m.put(8081, Router.Health.UP);
        assertEquals(8080, R.resolve("chat", "chat", true, phone(m), b, 0).port);
        m.put(8080, Router.Health.DOWN);
        Router.Route r = R.resolve("chat", "chat", true, phone(m), b, 1000);
        assertEquals(8081, r.port);
        assertTrue(String.join(",", r.tried), r.tried.get(0).startsWith("8080 down"));
        m.put(8080, Router.Health.UP);
        r = R.resolve("chat", "chat", true, phone(m), b, 2000);
        assertEquals("cooled for its breaker time, 8080 is skipped though it answers again", 8081, r.port);
        assertTrue(String.join(",", r.tried), r.tried.get(0).startsWith("8080 failed"));
    }
}
