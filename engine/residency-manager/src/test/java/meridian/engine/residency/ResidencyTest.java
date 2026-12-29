package meridian.engine.residency;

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
import meridian.engine.router.Router;
import meridian.engine.router.Table;
import meridian.kernel.json.Json;
import org.junit.Test;

/** The old ResidencyTest (Core 3.0.37) on the router's table; the old code's answers; starting and waiting. */
public final class ResidencyTest {
    static final Table T = table();
    static final Residency RES = new Residency(T);
    static Table table() { try { return Table.read(Files.readString(Paths.get("../router/src/test/resources/old-models.json")), Set.of("core", "chat", "gaming", "parallel", "nullcloud")); } catch (Exception e) { throw new IllegalStateException(e); } }
    private static Router.Probe probe(final Map<Integer, Router.Health> m) { return port -> { Router.Health h = m.get(port); return h == null ? Router.Health.DOWN : h; }; }

@Test
    public void theTableDecidesUnlessTheOwnerChose() {
        assertEquals("demand", RES.keep(8081, null));
        assertEquals(10, RES.idle(8081, null));
        assertEquals(0, RES.idle(8080, null));                  // Seat 1 never sleeps by default
        assertEquals("manual", RES.keep(8083, null));            // NullCloud's own: Core never touches it
        assertEquals("manual", RES.keep(9999, null));            // not a declared server
        String own = "{\"framework\":{\"8081\":{\"keep\":\"always\"},\"8082\":{\"keep\":\"demand\",\"idle\":30},\"8080\":{\"keep\":\"bogus\"}}}";
        assertEquals("always", RES.keep(8081, own));
        assertEquals(0, RES.idle(8081, own));                    // always never sleeps
        assertEquals(30, RES.idle(8082, own));
        assertEquals("demand", RES.keep(8080, own));             // a value that is no choice is ignored
        assertEquals("demand", RES.keep(8082, "not json"));
    }

    @Test
    public void aJobStartsTheFirstServerItMay() {
        Map<Integer, Router.Health> h = new HashMap<Integer, Router.Health>();
        assertEquals(8082, RES.target("judge", probe(h), null));
        assertEquals(8081, RES.target("fix", probe(h), null));   // fix is 8081, then 8080
        h.put(8081, Router.Health.UP);
        assertEquals(8080, RES.target("fix", probe(h), null));   // the router took 8081 already when it was free; here the next one down
        h.put(8082, Router.Health.LOADING);
        assertEquals(8082, RES.target("judge", probe(h), null)); // a loading one is waited for, not started twice
        assertEquals(8080, RES.target("write", probe(h), "{\"framework\":{\"8081\":{\"keep\":\"manual\"}}}"));
        assertEquals(0, RES.target("nojob", probe(h), null));
        String allManual = "{\"framework\":{\"8080\":{\"keep\":\"manual\"},\"8081\":{\"keep\":\"manual\"}}}";
        assertEquals(0, RES.target("chat", probe(new HashMap<Integer, Router.Health>()), allManual));
    }

    @Test
    public void aWakeNamesAPortOrAJob() {
        assertEquals(8081, RES.portOf("8081", null));
        assertEquals(8082, RES.portOf("judge", null));
        assertEquals(0, RES.portOf("8083", null));               // manual
        assertEquals(0, RES.portOf("8099", null));               // not declared
        assertEquals(0, RES.portOf("rm -rf", null));
        assertEquals(8080, RES.portOf("08080", null));            // as the old code: five digits are read as a port
        assertEquals(0, RES.portOf("008080", null));              // six are no port and no job
        assertEquals(0, RES.portOf(null, null));
    }

    @Test
    public void theScriptStartsOnlyItsPortAndStopsOnlyDemandServersForRoom() {
        String s = RES.wakeScript(8082, "{\"framework\":{\"8080\":{\"keep\":\"always\"}}}", WakeShellTest.fit(3000));
        assertTrue(s.contains("$HOME/.meridian/ports/8082/preset.env"));
        assertTrue(s.contains("http://127.0.0.1:8082/health"));
        assertTrue(s.contains("echo NOWAKE") && s.contains("NOFIT") && !s.contains("RAMPLUS") && !s.contains("SwapFree"));
        String eng = "{\"framework\":{\"8080\":{\"keep\":\"always\"}}}";
        java.util.Set<Integer> demand = new java.util.TreeSet<>(), named = new java.util.TreeSet<>();
        for (Table.Server sv : T.servers) if (sv.port != 8082 && "demand".equals(RES.keep(sv.port, eng))) demand.add(sv.port);
        for (String p : stopsOf(s).split(" ")) named.add(Integer.parseInt(p));
        assertEquals(demand, named);                 // an always port and a manual one are never stopped
        assertFalse(s.contains("for P2 in 8080") || s.contains(" 8083;"));
        assertTrue(s.endsWith("sh \"$E/start-port/script/start.sh\" \"$P\""));
    }

    @Test
    public void theOwnersIdleIsReadAsAndroidReadsIt() {
        assertEquals(30, Residency.whole(30.9));
        assertEquals(15, Residency.whole("15"));
        assertEquals(15, Residency.whole(" 15 "));   // Android's org.json trims a number in a string
        assertEquals(10, Residency.whole("1e1"));
        assertEquals(-1, Residency.whole("abc"));
        assertEquals(-1, Residency.whole(Boolean.TRUE));
        assertEquals(-1, Residency.whole(null));
        assertEquals(10, RES.idle(8081, "{\"framework\":{\"8081\":{\"idle\":721}}}"));   // out of range: the table's
    }

    @Test
    public void aPortIsStartedOnceAndTheSecondJobWaitsForIt() {
        Wake w = new Wake();
        assertTrue(w.claim(8081, 0));
        assertFalse(w.claim(8081, 1000));                   // the same start
        assertTrue(w.claim(8082, 1000));                    // another port starts on its own
        assertFalse(w.claim(8081, Residency.WAKE_MS));      // still the same start at exactly WAKE_MS
        assertTrue(w.claim(8081, Residency.WAKE_MS + 1));   // a start that never ended is old: start again
        w.done(8081);
        assertTrue(w.claim(8081, Residency.WAKE_MS + 2));
    }

    /** S26, 28 December: this sentence stood in Chat as the model's answer, and the model was ready a moment later */
    @Test
    public void aModelThatStillLoadsIsWaitedForAndIsNoAnswer() {
        assertTrue(Wake.loading(503, "{\"error\":{\"message\":\"Loading model\",\"type\":\"unavailable_error\",\"code\":503}}"));
        assertFalse("a full server is another thing", Wake.loading(503, "{\"status\":\"no slot available\"}"));
        assertFalse("a real answer that speaks of it", Wake.loading(200, "Loading model weights takes time."));
        assertFalse(Wake.loading(0, null));
        assertTrue("the wait does not cost more than the start itself", Wake.LOOK_MS <= 500);
    }

    @Test
    public void waitingForAStartedServer() {
        assertEquals(Wake.State.STARTED, Wake.step(Router.Health.UP, false, false, 1500));
        assertEquals(Wake.State.STARTED, Wake.step(Router.Health.BUSY, true, false, 200_000));
        assertEquals(Wake.State.WAIT, Wake.step(Router.Health.DOWN, false, false, 45_000));
        assertEquals(Wake.State.NEVER, Wake.step(Router.Health.DOWN, false, false, 45_001));   // never seen at all
        assertEquals(Wake.State.WAIT, Wake.step(Router.Health.LOADING, false, false, 60_000));  // seen loading now
        assertEquals(Wake.State.WAIT, Wake.step(Router.Health.DOWN, true, false, 60_000));      // seen loading before
        assertEquals(Wake.State.TOO_LONG, Wake.step(Router.Health.LOADING, true, false, Residency.WAKE_MS));
        assertEquals(Wake.State.CANCELLED, Wake.step(Router.Health.UP, true, true, 10));
        assertEquals("8081 still loading after 240 s", Wake.note(8081, Wake.State.TOO_LONG));
        assertEquals("8081 did not start (Chat › Tweaks › Framework)", Wake.note(8081, Wake.State.NEVER));
    }

    @SuppressWarnings("unchecked")
    @Test
    public void sameAsOld() throws Exception {
        Map<String, Object> g;
        try (InputStream in = new GZIPInputStream(getClass().getResourceAsStream("/golden-residency.json.gz"))) { g = (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        int[] ports = recordedPorts();
        String[] names = recordedNames();
        int n = 0;
        for (Object o : (List<Object>) g.get("cases")) {
            Map<String, Object> c = (Map<String, Object>) o; String eng = (String) c.get("engine"); Map<String, Object> hs = (Map<String, Object>) c.get("health");
            Router.Probe probe = hs == null ? null : port -> hs.containsKey(String.valueOf(port)) ? Router.Health.valueOf((String) hs.get(String.valueOf(port))) : Router.Health.DOWN;
            String at = "case " + n + " " + eng;
            for (int i = 0; i < ports.length; i++) {
                assertEquals(at, ((List<Object>) c.get("keep")).get(i), RES.keep(ports[i], eng));
                assertEquals(at, ((Double) ((List<Object>) c.get("idle")).get(i)).intValue(), RES.idle(ports[i], eng));
                assertEquals(at, ((List<Object>) c.get("wakeable")).get(i), RES.wakeable(ports[i], eng));
            }
            for (int i = 0; i < names.length; i++) {
                assertEquals(at, ((Double) ((List<Object>) c.get("target")).get(i)).intValue(), RES.target(names[i], probe, eng));
                assertEquals(at, ((Double) ((List<Object>) c.get("portOf")).get(i)).intValue(), RES.portOf(names[i], eng));
            }
            assertEquals(at, inOrder(stopsOf((String) c.get("script"))), inOrder(stopsOf(RES.wakeScript(((Double) c.get("scriptPort")).intValue(), eng, WakeShellTest.fit(1000)))));   // the same ports; which goes first is new (4.0.8)
            n++;
        }
        assertEquals(2500, n);
    }

    /**
     * Which servers the wake may stop for room: the same as the old script's (only demand ones, never always or manual).
     * The rest of the old script (1.2 x the file, RAM Plus counted, Chat's start.sh) is not kept: engine/fit decides now.
     */
    static java.util.List<String> inOrder(String ports) { java.util.List<String> l = new java.util.ArrayList<>(java.util.Arrays.asList(ports.split(" "))); java.util.Collections.sort(l); return l; }
    static String stopsOf(String script) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("for P2? in ([^;]*);").matcher(script);
        assertTrue(script, m.find()); return m.group(1);
    }

    /** the vectors the recorded golden was generated with (golden/Golden.java), not retyped here */
    static int[] recordedPorts() throws Exception {
        String src = Files.readString(Paths.get("golden/Golden.java"));
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("int\\[\\] PORTS = \\{([^}]*)}").matcher(src);
        if (!m.find()) throw new AssertionError("PORTS");
        String[] p = m.group(1).split(",");
        int[] o = new int[p.length];
        for (int i = 0; i < p.length; i++) o[i] = Integer.parseInt(p[i].trim());
        return o;
    }
    static String[] recordedNames() throws Exception {
        String src = Files.readString(Paths.get("golden/Golden.java"));
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("String\\[\\] NAMES = \\{([^}]*)}").matcher(src);
        if (!m.find()) throw new AssertionError("NAMES");
        String[] p = m.group(1).split(",");
        String[] o = new String[p.length];
        for (int i = 0; i < p.length; i++) {
            String t = p[i].trim();
            o[i] = "null".equals(t) ? null : t.substring(1, t.length() - 1);
        }
        return o;
    }
}
