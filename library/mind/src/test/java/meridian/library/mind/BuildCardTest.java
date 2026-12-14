package meridian.library.mind;

import static org.junit.Assert.*;

import org.junit.Test;

/** DUPLICATES.md C5: one result shape for both benchmark methods; the page writes the same card (bench-card.js) */
public final class BuildCardTest {
    static BuildCard card(String method) {
        BuildCard c = new BuildCard();
        c.port = "8080"; c.role = "chat"; c.model = "Qwen3.5-2B-Q4_K_M.gguf"; c.modelBytes = 1300000000L; c.build = "package"; c.device = "SM-S942B";
        c.ctx = "4096"; c.threads = "3"; c.cores = "6-8"; c.ngl = "99"; c.args = "-fa off"; c.ok = true; c.ppTps = 412.5; c.tgTps = 21.25; c.rssMb = 1800; c.method = method;
        return c;
    }

    /** the id tools/check/test_pages.js expects from the page's writer for the same configuration */
    @Test public void theSameConfigurationHasTheSameIdOnBothSides() {
        assertEquals("build-8080-" + Mind.sha256("8080\nchat\nQwen3.5-2B-Q4_K_M.gguf\n1300000000\npackage\nSM-S942B\n4096\n3\n6-8\n99\n-fa off").substring(0, 16), card("server").id());
        assertEquals("build-8080-12950fa1db133cd1", card("server").id());
        assertEquals("build-8080-1365f335121eb6d0", card("llama-bench").id());
    }

    @Test public void theMethodTravelsAndOldCardsAreServerCards() {
        BuildCard b = BuildCard.of(String.valueOf(card("llama-bench").put().get("body")));
        assertEquals("llama-bench", b.method);
        assertTrue(String.valueOf(card("llama-bench").put().get("body")).contains("Method: llama-bench"));
        assertEquals("server", BuildCard.of("x\nData: {\"port\":\"8080\",\"ok\":true,\"pp\":1,\"tg\":1}").method);
        try { BuildCard c = card("guess"); c.put(); fail("an unknown method is refused"); } catch (IllegalArgumentException e) { assertTrue(e.getMessage().contains("method")); }
        BuildCard c = card("llama-bench"); c.rssMb = 0;
        assertTrue("llama-bench reports no RAM", String.valueOf(c.put().get("body")).contains("real RAM not measured"));
        BuildCard s = card("server"); s.rssMb = 0;
        try { s.put(); fail("a server run carries its RAM"); } catch (IllegalArgumentException e) { assertTrue(e.getMessage().contains("RAM")); }
    }
}
