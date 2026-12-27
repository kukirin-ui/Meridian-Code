package meridian.checks.health;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.GZIPInputStream;
import meridian.checks.pulse.Pulse;
import meridian.kernel.json.Json;
import org.junit.BeforeClass;
import org.junit.Test;

/** The new self-check answers as the old MaintRules, Recovery, Roster and Maintenance did (golden/run.sh ran the old code unchanged). */
public class HealthSameAsOldTest {
    @SuppressWarnings("unchecked") static Map<String, Object> map(Object o) { return (Map<String, Object>) o; }
    @SuppressWarnings("unchecked") static List<Object> list(Object o) { return (List<Object>) o; }
    static long n(Object o) { return ((Double) o).longValue(); }
    static String s(Object o) { return (String) o; }
    static Map<String, Object> g;

    @BeforeClass public static void load() throws Exception {
        try (InputStream in = new GZIPInputStream(HealthSameAsOldTest.class.getResourceAsStream("/golden-health.json.gz"))) {
            g = map(Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)));
        }
    }

    @Test public void catalogue() {
        int i = 0;
        int embed = meridian.bus.ports.Ports.model("embedding");
        java.util.regex.Pattern moved = java.util.regex.Pattern.compile(
            "(connection refused|failed to connect|couldn't connect)[^\\n]{0,80}(" + embed + ")|(" + embed + ")[^\\n]{0,80}(connection refused|failed to connect)",
            java.util.regex.Pattern.CASE_INSENSITIVE);
        java.util.regex.Pattern earlier = java.util.regex.Pattern.compile(
            "no space left on device|ENOSPC|disk full|SQLITE_FULL|database or disk is full|database disk image is malformed|SQLiteDatabaseCorruptException|file is not a database|SQLITE_CORRUPT",
            java.util.regex.Pattern.CASE_INSENSITIVE);
        for (Object o : list(g.get("catalogue"))) {
            Map<String, Object> c = map(o); String t = s(c.get("t"));
            Catalogue.Rule r = Catalogue.match(t);
            String got = r == null ? null : r.key;
            // The recorded key is the old grouping, where today's embedding port still counted as a chat server.
            // It is search now, and that rule is earlier than the ones that used to win on the same text.
            if (!java.util.Objects.equals(c.get("key"), got)) {
                assertEquals("key " + i, "search", got);
                assertTrue("embedding port moved, earlier rules still win: " + i, t != null && moved.matcher(t).find() && !earlier.matcher(t).find());
            }
            assertEquals("gist " + i, c.get("gist"), Catalogue.gist(t));
            if (t != null) assertEquals("same " + i, c.get("same"), Catalogue.sameAs(t));
            i++;
        }
        assertEquals(3000, i);
    }

    @Test public void recovery() {
        for (Object o : list(g.get("recovery"))) {
            Map<String, Object> c = map(o);
            assertEquals(c.get("out"), Recovery.of((Boolean) c.get("allowed"), (Boolean) c.get("cancelled"), (Boolean) c.get("error"), (Boolean) c.get("ran"), (Boolean) c.get("still")).name());
        }
        for (Object o : list(g.get("records"))) {
            Map<String, Object> c = map(o);
            assertEquals(c.get("out"), Recovery.record(s(c.get("req")), s(c.get("target")), s(c.get("action")), s(c.get("approval")), Recovery.Outcome.valueOf(s(c.get("o"))),
                (int) n(c.get("attempt")), (int) n(c.get("max")), s(c.get("after"))));
        }
        for (Object o : list(g.get("windows"))) {
            Map<String, Object> c = map(o); Recovery.Window w = new Recovery.Window(n(c.get("win")), (int) n(c.get("max")));
            for (Object so : list(c.get("steps"))) {
                Map<String, Object> st = map(so);
                if (st.containsKey("reset")) { w.reset(); continue; }
                assertEquals(st.get("step"), w.failed(n(st.get("t"))).name());
                assertEquals(n(st.get("count")), w.count());
            }
        }
    }

    static Roster.CheckIn checkin(Object o) {
        if (o == null) return null;
        Map<String, Object> c = map(o);
        return new Roster.CheckIn(c.containsKey("at") ? n(c.get("at")) : 0, c.containsKey("topo") ? s(c.get("topo")) : "", (Boolean) c.get("helper"),
            Boolean.TRUE.equals(c.get("active")), c.containsKey("miss") ? list(c.get("miss")) : null, c.containsKey("mods") ? list(c.get("mods")) : null);
    }

    @Test public void roster() {
        int i = 0;
        for (Object o : list(g.get("roster"))) {
            Map<String, Object> c = map(o); Roster.Facts f = null;
            if (c.get("f") != null) {
                Map<String, Object> fj = map(c.get("f")); f = new Roster.Facts();
                f.installed = (Boolean) fj.get("installed"); f.versionCode = n(fj.get("code")); f.versionName = s(fj.get("name"));
                f.lastUpdate = n(fj.get("update")); f.lastCrash = n(fj.get("crash")); f.checkin = checkin(fj.get("checkin"));
            }
            Roster.Verdict v = Roster.judge(f, n(c.get("core")), s(c.get("topo")), (Boolean) c.get("helper"), n(c.get("now")));
            assertEquals("status " + i, c.get("status"), v.status.name());
            assertEquals("why " + i, c.get("why"), v.why);
            assertEquals("seen " + i, n(c.get("seen")), v.seen);
            assertEquals("synced " + i, c.get("synced"), v.synced());
            assertEquals("missing " + i, c.get("missing"), new ArrayList<Object>(Roster.missing(f == null ? null : f.checkin)));
            assertEquals("modules " + i, c.get("modules"), new ArrayList<Object>(Roster.modules(f == null ? null : f.checkin)));
            i++;
        }
    }

    @Test public void rulesSummaryShownAndFixes() {
        for (Object o : list(g.get("auto"))) {
            Map<String, Object> c = map(o);
            assertEquals(c.get("auto"), SelfCheck.autoAllowed(s(c.get("mode")), (Boolean) c.get("sus"), (Boolean) c.get("safe"), (int) n(c.get("tries"))));
        }
        for (Object o : list(g.get("summary"))) { Map<String, Object> c = map(o); { String now = SelfCheck.summary((int) n(c.get("need")), (int) n(c.get("worth"))); assertTrue("the old words first; since 4.2.3 what is worth a look is counted too: " + now, now.startsWith(String.valueOf(c.get("out")))); } }
        for (Object o : list(g.get("shown"))) { Map<String, Object> c = map(o); assertEquals(c.get("out"), SelfCheck.stillShown(n(c.get("e")), n(c.get("r")))); }
        for (Map.Entry<String, Object> e : map(g.get("fix")).entrySet()) assertEquals(e.getKey(), e.getValue(), SelfCheck.FIX_TEXT.get(e.getKey()));
    }

    @Test public void repairScore() {
        for (Object o : list(g.get("score"))) {
            Map<String, Object> c = map(o); List<String[]> rows = new ArrayList<>();
            for (Object r : list(c.get("rows"))) rows.add(new String[] { s(map(r).get("event")), s(map(r).get("decision")) });
            Map<String, Object> want = map(c.get("out")), got = SelfCheck.repairScore(rows);
            for (String k : want.keySet())
                assertEquals(k, want.get(k) == null ? null : n(want.get(k)), got.get(k) == null ? null : ((Number) got.get(k)).longValue());
        }
    }

    @Test public void beatFindings() {
        for (Object o : list(g.get("beats"))) {
            Map<String, Object> c = map(o), nj = map(c.get("node"));
            SelfCheck.Node node = new SelfCheck.Node(s(nj.get("id")), s(nj.get("name")), Pulse.State.valueOf(s(nj.get("state"))), s(nj.get("say")), s(nj.get("repair")), s(nj.get("manual")));
            Set<String> said = new HashSet<>(); for (Object x : list(c.get("said"))) said.add(s(x));
            List<SelfCheck.Finding> got = SelfCheck.beatFindings(node, said); List<Object> want = list(c.get("out"));
            assertEquals(want.size(), got.size());
            for (int i = 0; i < got.size(); i++) {
                Map<String, Object> w = map(want.get(i)); SelfCheck.Finding f = got.get(i);
                assertEquals(w.get("id"), f.id); assertEquals(n(w.get("level")), f.level); assertEquals(w.get("title"), f.title); assertEquals(w.get("why"), f.why);
                assertEquals(w.get("fix"), f.fix); assertEquals(w.get("auto"), f.auto); assertEquals(w.get("where"), f.where);
            }
        }
    }

    @Test public void termuxOutput() {
        int i = 0;
        for (Object o : list(g.get("termux"))) {
            Map<String, Object> c = map(o); String text = s(c.get("text")), err = s(c.get("err"));
            assertEquals("step " + i, c.get("step"), SelfCheck.stepOf(text));
            assertEquals("verdict " + i, c.get("verdict"), SelfCheck.searchVerdict(text, (int) n(c.get("code")), err));
            assertEquals("why " + i, c.get("why"), SelfCheck.plainWhy(text + "\n" + (err == null ? "" : err)));
            i++;
        }
    }
}
