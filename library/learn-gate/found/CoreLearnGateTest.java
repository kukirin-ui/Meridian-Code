// found: clean-meridian@5cc46d7 apps/core/android/core/src/test/java/com/meridian/core/mind/CoreLearnGateTest.java, whole file (lines 1-84)
package com.meridian.core.mind;

import static org.junit.Assert.*;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** NullCloud research promotion gate (Core-owned): regression fixtures the MASTER-LEARNING-GATE note asked for. */
public class CoreLearnGateTest {
    static String card(String... urls) throws Exception {
        JSONArray s = new JSONArray(); for (String u : urls) s.put(u);
        return new JSONObject().put("from", "nullcloud:learn").put("title", "Termux storage").put("intent", "Give Termux access to shared storage")
            .put("context", "Android 14+").put("method", "Run termux-setup-storage and allow the prompt").put("sources", s).toString();
    }

    @Test public void twoRegistrableDomainsPassButAreNotVerified() throws Exception {
        CoreLearnGate.Decision d = CoreLearnGate.check(card("https://wiki.termux.com/wiki/Storage", "https://github.com/termux/termux-app/issues/1"));
        assertTrue(d.reason, d.allow);
        assertEquals(2, d.independentDomains);
        assertTrue(d.reason.contains("not VERIFIED"));
    }

    @Test public void oneSourceSubdomainsDuplicatesAndBadUrlsAreHeld() throws Exception {
        assertFalse(CoreLearnGate.check(card("https://wiki.termux.com/a")).allow);
        assertFalse("subdomains are one domain", CoreLearnGate.check(card("https://wiki.termux.com/a", "https://www.termux.com/b")).allow);
        assertFalse("the same URL twice", CoreLearnGate.check(card("https://a.example.org/x", "https://a.example.org/x")).allow);
        assertFalse("not http(s), an IP, localhost", CoreLearnGate.check(card("ftp://x.org/a", "http://127.0.0.1/b", "http://localhost/c")).allow);
        assertEquals("co.uk counts as a suffix", 1, CoreLearnGate.check(card("https://a.bbc.co.uk/x", "https://b.bbc.co.uk/y")).independentDomains);
    }

    @Test public void incompleteMalformedOversizedAndSensitiveAreHeld() throws Exception {
        assertFalse(CoreLearnGate.check(new JSONObject().put("from", "nullcloud:learn").put("title", "x").toString()).allow);
        assertFalse(CoreLearnGate.check("{not json").allow);
        assertFalse(CoreLearnGate.check(null).allow);
        StringBuilder big = new StringBuilder(); while (big.length() < 13000) big.append("aaaaaaaaaa");
        assertFalse(CoreLearnGate.check(big.toString()).allow);
        String c = new JSONObject(card("https://a.org/1", "https://b.org/2")).put("method", "set api key to the value from the dashboard").toString();
        assertFalse(CoreLearnGate.check(c).allow);
    }

    /* 3.0.30 cards of 3-5 questions and answers (NullCloud's reading and Learn): every answer must be in the card's excerpt */
    static JSONObject qaCard(String from, int n, String... urls) throws Exception {
        String[] a = { "Solar panels turn light into electricity using photovoltaic cells.", "The efficiency of a typical panel is about 20 percent.",
            "The inverter converts direct current into alternating current.", "Cleaning panels twice a year keeps output close to the rated value.",
            "Panels are installed on roofs in many countries.", "Solar power is the cheapest new electricity in most markets." };
        JSONArray qa = new JSONArray(); StringBuilder ex = new StringBuilder("Source excerpt (the answers are its sentences, word for word):");
        for (int i = 0; i < n; i++) { qa.put(new JSONObject().put("q", "Complete from the source: question " + (i + 1) + "?").put("a", a[i])); ex.append("\n").append(a[i]); }
        JSONArray s = new JSONArray(); for (String u : urls) s.put(u);
        return new JSONObject().put("from", from).put("title", "solar panels: Solar").put("intent", "Answer questions about solar panels from the source")
            .put("context", ex.toString()).put("method", "How it was made: model-free; sentences scored. Source: " + (urls.length > 0 ? urls[0] : "text the owner pasted") + ".")
            .put("sources", s).put("qa", qa);
    }

    @Test public void aReadCardWhoseAnswersAreInItsExcerptPasses() throws Exception {
        CoreLearnGate.Decision d = CoreLearnGate.check(qaCard("nullcloud:read", 4, "https://example.org/solar").toString());
        assertTrue(d.reason, d.allow);
        assertTrue(d.reason.contains("not VERIFIED"));
        assertTrue("pasted text has no page", CoreLearnGate.check(qaCard("nullcloud:read", 3).toString()).allow);
    }

    @Test public void qaCardsOutsideTheRulesAreHeld() throws Exception {
        assertFalse("two answers are too few", CoreLearnGate.check(qaCard("nullcloud:read", 2, "https://example.org/a").toString()).allow);
        assertFalse("six answers are too many", CoreLearnGate.check(qaCard("nullcloud:read", 6, "https://example.org/a").toString()).allow);
        JSONObject c = qaCard("nullcloud:read", 3, "https://example.org/a");
        c.getJSONArray("qa").getJSONObject(1).put("a", "An answer the source never gave anywhere.");
        assertFalse("an answer not in the excerpt", CoreLearnGate.check(c.toString()).allow);
        c = qaCard("nullcloud:read", 3, "https://example.org/a");
        c.getJSONArray("qa").getJSONObject(0).put("q", "Not a question");
        assertFalse("a question without a question mark", CoreLearnGate.check(c.toString()).allow);
        c = qaCard("nullcloud:read", 3);
        c.put("method", "How it was made: model-free.");
        assertFalse("no page and no pasted text", CoreLearnGate.check(c.toString()).allow);
        /* a Learn card with questions still needs two independent sites */
        assertFalse(CoreLearnGate.check(qaCard("nullcloud:learn", 3, "https://a.org/1").toString()).allow);
        assertTrue(CoreLearnGate.check(qaCard("nullcloud:learn", 3, "https://a.org/1", "https://b.org/2").toString()).allow);
    }

    @Test public void otherLearningIsNotThisGatesBusiness() throws Exception {
        CoreLearnGate.Decision d = CoreLearnGate.check(new JSONObject().put("from", "owner").put("title", "x").toString());
        assertTrue(d.allow);
    }
}
