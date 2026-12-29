package meridian.library.learngate;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import meridian.kernel.json.Json;
import org.junit.Test;

/** The old CoreLearnGateTest, unchanged but for the names and the JSON; and the old gate's own answers on 6,000 random cards. */
public class LearnGateTest {
    static Map<String, Object> obj(Object... kv) { Map<String, Object> m = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]); return m; }
    static String card(String... urls) {
        return Json.json(obj("from", "nullcloud:learn", "title", "Termux storage", "intent", "Give Termux access to shared storage",
            "context", "Android 14+", "method", "Run termux-setup-storage and allow the prompt", "sources", List.of((Object[]) urls)));
    }

    @Test public void twoRegistrableDomainsPassButAreNotVerified() {
        LearnGate.Decision d = LearnGate.check(card("https://wiki.termux.com/wiki/Storage", "https://github.com/termux/termux-app/issues/1"));
        assertTrue(d.reason, d.allow); assertEquals(2, d.independentDomains); assertTrue(d.reason.contains("not VERIFIED"));
    }

    @Test public void oneSourceSubdomainsDuplicatesAndBadUrlsAreHeld() {
        assertFalse(LearnGate.check(card("https://wiki.termux.com/a")).allow);
        assertFalse("subdomains are one domain", LearnGate.check(card("https://wiki.termux.com/a", "https://www.termux.com/b")).allow);
        assertFalse("the same URL twice", LearnGate.check(card("https://a.example.org/x", "https://a.example.org/x")).allow);
        assertFalse("not http(s), an IP, localhost", LearnGate.check(card("ftp://x.org/a", "http://127.0.0.1/b", "http://localhost/c")).allow);
        assertEquals("co.uk counts as a suffix", 1, LearnGate.check(card("https://a.bbc.co.uk/x", "https://b.bbc.co.uk/y")).independentDomains);
    }

    @Test public void incompleteMalformedOversizedAndSensitiveAreHeld() {
        assertFalse(LearnGate.check(Json.json(obj("from", "nullcloud:learn", "title", "x"))).allow);
        assertFalse(LearnGate.check("{not json").allow);
        assertFalse(LearnGate.check(null).allow);
        StringBuilder big = new StringBuilder(); while (big.length() < 13000) big.append("aaaaaaaaaa");
        assertFalse(LearnGate.check(big.toString()).allow);
        @SuppressWarnings("unchecked") Map<String, Object> c = (Map<String, Object>) Json.parse(card("https://a.org/1", "https://b.org/2"));
        c.put("method", "set api key to the value from the dashboard");
        assertFalse(LearnGate.check(Json.json(c)).allow);
    }

    static Map<String, Object> qaCard(String from, int n, String... urls) {
        String[] a = { "Solar panels turn light into electricity using photovoltaic cells.", "The efficiency of a typical panel is about 20 percent.",
            "The inverter converts direct current into alternating current.", "Cleaning panels twice a year keeps output close to the rated value.",
            "Panels are installed on roofs in many countries.", "Solar power is the cheapest new electricity in most markets." };
        List<Object> qa = new ArrayList<>(); StringBuilder ex = new StringBuilder("Source excerpt (the answers are its sentences, word for word):");
        for (int i = 0; i < n; i++) { qa.add(obj("q", "Complete from the source: question " + (i + 1) + "?", "a", a[i])); ex.append("\n").append(a[i]); }
        return obj("from", from, "title", "solar panels: Solar", "intent", "Answer questions about solar panels from the source", "context", ex.toString(),
            "method", "How it was made: model-free; sentences scored. Source: " + (urls.length > 0 ? urls[0] : "text the owner pasted") + ".",
            "sources", List.of((Object[]) urls), "qa", qa);
    }
    @SuppressWarnings("unchecked") static Map<String, Object> qa(Map<String, Object> c, int i) { return (Map<String, Object>) ((List<Object>) c.get("qa")).get(i); }

    @Test public void aReadCardWhoseAnswersAreInItsExcerptPasses() {
        LearnGate.Decision d = LearnGate.check(Json.json(qaCard("nullcloud:read", 4, "https://example.org/solar")));
        assertTrue(d.reason, d.allow); assertTrue(d.reason.contains("not VERIFIED"));
        assertTrue("pasted text has no page", LearnGate.check(Json.json(qaCard("nullcloud:read", 3))).allow);
    }

    @Test public void qaCardsOutsideTheRulesAreHeld() {
        assertFalse("two answers are too few", LearnGate.check(Json.json(qaCard("nullcloud:read", 2, "https://example.org/a"))).allow);
        assertFalse("six answers are too many", LearnGate.check(Json.json(qaCard("nullcloud:read", 6, "https://example.org/a"))).allow);
        Map<String, Object> c = qaCard("nullcloud:read", 3, "https://example.org/a"); qa(c, 1).put("a", "An answer the source never gave anywhere.");
        assertFalse("an answer not in the excerpt", LearnGate.check(Json.json(c)).allow);
        c = qaCard("nullcloud:read", 3, "https://example.org/a"); qa(c, 0).put("q", "Not a question");
        assertFalse("a question without a question mark", LearnGate.check(Json.json(c)).allow);
        c = qaCard("nullcloud:read", 3); c.put("method", "How it was made: model-free.");
        assertFalse("no page and no pasted text", LearnGate.check(Json.json(c)).allow);
        assertFalse(LearnGate.check(Json.json(qaCard("nullcloud:learn", 3, "https://a.org/1"))).allow);
        assertTrue(LearnGate.check(Json.json(qaCard("nullcloud:learn", 3, "https://a.org/1", "https://b.org/2"))).allow);
    }

    @Test public void otherLearningIsNotThisGatesBusiness() { assertTrue(LearnGate.check(Json.json(obj("from", "owner", "title", "x"))).allow); }

    @SuppressWarnings("unchecked")
    @Test public void sameAsOld() throws Exception {
        Map<String, Object> g;
        try (InputStream in = new GZIPInputStream(getClass().getResourceAsStream("/golden-learn-gate.json.gz"))) { g = (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        int i = 0;
        for (Object o : (List<Object>) g.get("cards")) {
            Map<String, Object> c = (Map<String, Object>) o;
            LearnGate.Decision d = LearnGate.check((String) c.get("raw"));
            assertEquals("allow " + i + " " + c.get("raw"), c.get("allow"), d.allow);
            assertEquals("reason " + i, c.get("reason"), d.reason);
            assertEquals("domains " + i, ((Double) c.get("n")).intValue(), d.independentDomains);
            i++;
        }
        assertEquals(6000, i);
        for (Object o : (List<Object>) g.get("hosts")) { Map<String, Object> h = (Map<String, Object>) o; assertEquals((String) h.get("u"), h.get("d"), LearnGate.registrable((String) h.get("u"))); }
    }

    /** a hundred cards written from the gate's own description by someone who had not seen its tests: numbers changed, sentences that are not in the source, one domain dressed as two */
    @SuppressWarnings("unchecked")
    @Test public void ahundredCardsFromOutside() throws Exception {
        List<Object> all; try (InputStream in = getClass().getResourceAsStream("/hundred-cards.json")) { all = (List<Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        assertEquals(100, all.size()); List<String> no = new ArrayList<>();
        for (Object o : all) { Map<String, Object> c = (Map<String, Object>) o; LearnGate.Decision d = LearnGate.check((String) c.get("raw"));
            if (d.allow != (Boolean) c.get("allow")) no.add(c.get("id") + ": expected " + c.get("allow") + ", " + d.allow + " (" + d.reason + ")"); }
        assertEquals(String.join("\n", no), 0, no.size());
    }
}
