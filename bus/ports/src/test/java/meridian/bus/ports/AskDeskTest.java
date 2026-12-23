package meridian.bus.ports;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import meridian.kernel.json.Json;
import org.junit.Test;

/** Core's desk between an app that asks and the app that has the engine: the real rules of the ports, a clock that moves with
 *  each pause, and a page that takes an ask (or is closed). */
public class AskDeskTest {
    /** the ask ports in memory; every write goes through PortRules as on the phone */
    static class Ports4 implements AskDesk.Line {
        long t = 1_000_000; final Map<String, List<String>> box = new LinkedHashMap<>(); final List<Map<String, Object>> back = new ArrayList<>(); final List<String> sent = new ArrayList<>();
        java.util.function.Consumer<Map<String, Object>> page;   /* an open app's page: gets each message once; null: closed */
        java.util.function.Supplier<java.util.function.Consumer<Map<String, Object>>> start;   /* an engine page that starts: null until it runs */
        public String send(String app, String json) {
            String no = PortRules.check("send", "cmd.ask." + app, "core", json); if (no != null) return no;
            sent.add(app + " " + json);
            box.computeIfAbsent(app, k -> new ArrayList<>()).add(json); return null;
        }
        @SuppressWarnings("unchecked") static Map<String, Object> m(String s) { return (Map<String, Object>) Json.parse(s); }
        public boolean waiting(String app, String id) { for (String s : box.getOrDefault(app, new ArrayList<>())) if (id.equals(m(s).get("id")) && "ask".equals(m(s).get("kind"))) return true; return false; }
        public boolean withdraw(String app, String id) { return box.getOrDefault(app, new ArrayList<>()).removeIf(s -> id.equals(m(s).get("id"))); }
        public List<Map<String, Object>> answers() { List<Map<String, Object>> l = new ArrayList<>(back); back.clear(); return l; }
        public void pause(long ms) {
            t += ms;
            java.util.function.Consumer<Map<String, Object>> page = start != null ? start.get() : this.page;
            if (page != null) for (List<String> l : box.values()) { List<String> all = new ArrayList<>(l); l.clear(); for (String s : all) page.accept(m(s)); }
        }
        void answer(Object id, String from, String body) { Map<String, Object> a = new LinkedHashMap<>(); a.put("id", id); a.put("from", from); a.put("body", body); back.add(a); }
    }
    final Ports4 line = new Ports4();
    final AskDesk desk = new AskDesk(line, () -> line.t, s -> s.replaceAll("hf_[a-z]{20}", "<SECRET>").replaceAll("Cookie: [^\\s;]+", "Cookie: <SECRET>"));
    static final String FIX = "{\"engine\":\"repair\",\"ask\":\"fix\",\"run\":\"r1\",\"seconds\":60,\"input\":{\"text\":\"%s\"}}";
    Map<String, Object> ask(String app, String body) { return Ports4.m(desk.answer(app, body, () -> false)); }

    @Test public void anOpenAppAnswersInTheOneForm() {
        line.page = m -> { if ("ask".equals(m.get("kind"))) { Map<String, Object> q = Ports4.m((String) m.get("body"));
            assertEquals("chat", q.get("from")); assertEquals("fix", q.get("ask"));
            line.answer("someone-elses", "parallel", "{\"state\":\"done\",\"output\":{\"verdict\":\"wrong\"}}");
            line.answer(m.get("id"), "parallel", "{\"state\":\"done\",\"output\":{\"verdict\":\"pass\",\"evidence\":\"it ran\",\"used\":[\"f1\"],\"files\":[]},\"why\":\"\"}");
            line.answer(m.get("id"), "gaming", "{\"state\":\"done\",\"output\":{\"verdict\":\"forged\"}}");   /* not the app that got it */ } };
        Map<String, Object> r = ask("chat", String.format(FIX, "x"));
        assertEquals("done", r.get("state")); assertEquals("pass", r.get("verdict")); assertEquals("it ran", r.get("evidence")); assertEquals("[f1]", String.valueOf(r.get("used"))); assertEquals("r1", r.get("run"));
        assertEquals(java.util.Arrays.asList("run", "state", "verdict", "output", "evidence", "used", "why"), new ArrayList<>(r.keySet()));
    }
    @Test public void aClosedAppIsNamedAndNothingStaysOnItsPort() {
        long t0 = line.t; Map<String, Object> r = ask("chat", String.format(FIX, "x"));
        assertEquals("refused", r.get("state")); assertTrue(String.valueOf(r.get("why")).contains("Open Parallel, then ask again"));
        assertTrue(line.t - t0 <= AskDesk.TAKE_MS + AskDesk.LOOK_MS); assertTrue(line.box.get("parallel").isEmpty());
    }
    /** the app that is closed: its engine page starts after some looks, takes what then waits, and may end */
    class Closed implements AskDesk.Host {
        String cannot; int opens, dones; long readyAt = Long.MAX_VALUE; long needs = 7_000; boolean gone; java.util.function.Consumer<Map<String, Object>> engine;
        public String open(String app) { assertEquals("parallel", app); if (cannot != null) return cannot; opens++; long at = line.t + needs; readyAt = at;
            line.start = () -> line.t >= readyAt ? engine : null; return null; }
        boolean there; int joins; public boolean join(String app) { if (there) joins++; return there; }
        public boolean lost(String app) { return gone; }
        public void done(String app) { dones++; line.start = null; line.page = null; }
    }
    @Test public void aClosedAppsEnginesStartWithoutItsScreen() {
        Closed c = new Closed(); c.engine = m -> { if ("ask".equals(m.get("kind"))) line.answer(m.get("id"), "parallel", "{\"state\":\"done\",\"output\":{\"verdict\":\"pass\"}}"); }; desk.host(c);
        Map<String, Object> r = ask("chat", String.format(FIX, "x"));
        assertEquals("done", r.get("state")); assertEquals("pass", r.get("verdict")); assertEquals(1, c.opens); assertEquals("the page may end once it answered", 1, c.dones);
        assertTrue("handed over anew while it started, so the page never gets an old ask", line.sent.size() >= 3); assertTrue(line.box.get("parallel").isEmpty());
    }
    @Test public void aSecondAskHoldsThePageTheFirstOneStarted() {
        Closed c = new Closed(); c.there = true; desk.host(c); line.page = m -> line.answer(m.get("id"), "parallel", "{\"state\":\"done\",\"output\":{\"verdict\":\"pass\"}}");
        assertEquals("done", ask("chat", String.format(FIX, "x")).get("state")); assertEquals(1, c.joins); assertEquals(0, c.opens); assertEquals("held until it is done too", 1, c.dones);
    }
    @Test public void enginesThatDoNotStartOrStopAreSaid() {
        Closed c = new Closed(); c.needs = 10_000_000; desk.host(c); c.engine = m -> { };
        Map<String, Object> r = ask("chat", String.format(FIX, "x"));
        assertEquals("refused", r.get("state")); assertTrue(String.valueOf(r.get("why")).contains("did not start")); assertEquals(1, c.dones); assertTrue(line.box.get("parallel").isEmpty());
        c.needs = 0; c.engine = m -> c.gone = true; long t0 = line.t;   /* it takes the ask and then its process ends */
        r = ask("chat", String.format(FIX, "x"));
        assertEquals("failed", r.get("state")); assertTrue(String.valueOf(r.get("why")).contains("stopped while it worked")); assertTrue("not waited for to the end of the time", line.t - t0 < 20_000); assertEquals(2, c.dones);
        c.gone = false; c.cannot = "Its storage is still moving."; r = ask("chat", String.format(FIX, "x"));
        assertEquals("refused", r.get("state")); assertTrue(String.valueOf(r.get("why")).contains("Its storage is still moving. Open Parallel, then ask again.")); assertEquals("nothing opened, nothing to end", 2, c.dones);
    }
    @Test public void aStopAndTheTimeLimitReachTheOtherApp() {
        AtomicBoolean stop = new AtomicBoolean(); List<Object> kinds = new ArrayList<>();
        line.page = m -> { kinds.add(m.get("kind")); stop.set(true); };
        assertEquals("stopped", Ports4.m(desk.answer("chat", String.format(FIX, "x"), stop::get)).get("state"));
        line.pause(1); assertEquals("[ask, ask-stop]", kinds.toString());
        kinds.clear(); line.page = m -> kinds.add(m.get("kind")); long t0 = line.t;
        Map<String, Object> r = ask("chat", String.format(FIX, "x")); line.pause(1);
        assertEquals("failed", r.get("state")); assertTrue(String.valueOf(r.get("why")).contains("time")); assertTrue(line.t - t0 >= 60_000 && line.t - t0 < 62_000); assertEquals("[ask, ask-stop]", kinds.toString());
    }
    @Test public void whoMayAskWhatAndHowMuch() {
        assertEquals("refused", ask(null, String.format(FIX, "x")).get("state")); assertEquals("refused", ask("evil", String.format(FIX, "x")).get("state"));
        assertTrue(String.valueOf(ask("chat", "{\"engine\":\"phone\",\"ask\":\"do\",\"input\":{}}").get("why")).contains("phone.do"));
        assertEquals("The question could not be read.", ask("chat", "{nope").get("why"));
        Map<String, Object> big = ask("chat", String.format(FIX, "x".repeat(AskDesk.MAX_CHARS)));
        assertEquals("refused", big.get("state")); assertTrue(String.valueOf(big.get("why")).contains("too large")); assertTrue("nothing was handed on", line.sent.isEmpty());
        line.page = m -> line.answer(m.get("id"), "parallel", "{\"state\":\"done\",\"output\":{\"text\":\"" + "y".repeat(AskDesk.MAX_CHARS) + "\"}}");
        assertTrue(String.valueOf(ask("chat", String.format(FIX, "x")).get("why")).startsWith("The answer is too large"));
        assertEquals("refused", ask("parallel", String.format(FIX, "x")).get("state"));
    }
    @Test public void secretsAreMaskedBothWaysAndTheAskersMarksStay() {
        String key = "hf_abcdefghijklmnopqrst"; String[] saw = { "" };
        line.page = m -> { saw[0] = (String) m.get("body"); line.answer(m.get("id"), "parallel", "{\"state\":\"done\",\"output\":{\"text\":\"" + key + " Cookie: <SECRET-2>\"}}"); };
        Map<String, Object> r = ask("chat", String.format(FIX, key + " Cookie: <SECRET-2>"));
        assertFalse(saw[0].contains(key)); assertTrue(saw[0].contains("<SECRET> Cookie: <SECRET-2>"));
        assertEquals("<SECRET> Cookie: <SECRET-2>", ((Map<?, ?>) r.get("output")).get("text"));
    }
    @Test public void coreAnswersWhatItCanAndPassesOnWhatItCannot() {
        desk.local("repair.diagnose", (in, app, st) -> { if (in.get("deep") != null) return null; Map<String, Object> o = new LinkedHashMap<>(); o.put("verdict", ""); o.put("by", "core for " + app); return o; });
        desk.local("knowledge.keep", (in, app, st) -> { throw new IllegalArgumentException("a proven fix needs its test"); });
        Map<String, Object> r = ask("gaming", "{\"engine\":\"repair\",\"ask\":\"diagnose\",\"input\":{}}");
        assertEquals("core for gaming", ((Map<?, ?>) r.get("output")).get("by")); assertTrue(line.sent.isEmpty());
        assertTrue(String.valueOf(ask("gaming", "{\"engine\":\"repair\",\"ask\":\"diagnose\",\"input\":{\"deep\":true}}").get("why")).contains("Open Parallel"));
        r = ask("gaming", "{\"engine\":\"knowledge\",\"ask\":\"keep\",\"input\":{}}");
        assertEquals("failed", r.get("state")); assertEquals("a proven fix needs its test", r.get("why"));
        assertEquals("failed", ask("gaming", "{\"engine\":\"knowledge\",\"ask\":\"find\",\"input\":{}}").get("state"));
        try { desk.local("nobody.knows", (in, app, st) -> null); fail(); } catch (IllegalArgumentException e) { assertTrue(e.getMessage().contains("nobody.knows")); }
    }
    @Test public void onlyCorePutsAnAskOnAnAppsPort() {
        String a = "{\"kind\":\"ask\",\"id\":\"a1\",\"body\":\"{}\"}", back = "{\"kind\":\"ask-answer\",\"id\":\"a1\",\"body\":\"{}\"}";
        assertNull(PortRules.check("send", "cmd.ask.parallel", "core", a)); assertNotNull(PortRules.check("send", "cmd.ask.parallel", "chat", a));
        assertNull(PortRules.check("send", "cmd.ask.core", "parallel", back)); assertNotNull(PortRules.check("send", "cmd.ask.core", "parallel", a)); assertNotNull(PortRules.check("send", "cmd.ask.parallel", "core", back));
        assertNotNull(PortRules.check("send", "cmd.ask.parallel", null, a)); assertNotNull(PortRules.check("take", "cmd.ask.parallel", "chat", null));
    }
}
