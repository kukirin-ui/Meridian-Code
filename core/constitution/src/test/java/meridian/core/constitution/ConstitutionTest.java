package meridian.core.constitution;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.Test;

import meridian.kernel.proof.Proof;
import meridian.library.testdb.PyDb;

/** The gate: suspended refuses all; a consequential action needs all eight proof parts; the shipped file reads. */
public class ConstitutionTest {
    static Map<String, Object> full() { Map<String, Object> p = new LinkedHashMap<>(); for (String f : Proof.FIELDS) p.put(f, "x"); return p; }

    @Test public void theShippedConstitutionReads() throws Exception {
        Constitution c = new Constitution(Files.readString(Paths.get("conf/constitution.json")));
        assertTrue(c.version() >= 1); assertEquals(64, c.hash().length()); assertFalse(c.rules().isEmpty());
    }

    @Test public void gate() {
        Constitution c = new Constitution(null);
        assertTrue(c.consequential("helper.apply") && !c.consequential("chat.answer"));
        assertEquals("C5", c.permit(true, "chat.answer", null).rule);
        assertEquals("C4", c.permit(false, "helper.apply", new LinkedHashMap<>()).rule);
        assertNull(c.permit(false, "helper.apply", full()).why);
        assertNull(c.permit(false, "chat.answer", null).why);
    }

    @Test public void proofAndVerificationUseTheSameLedgerWriter() throws Exception {
        String api = Files.readString(Paths.get("src/android/java/com/meridian/core/constitution/ConstitutionApi.java"));
        assertTrue(api.contains("MindApi.add(\"mind.proof\", Split.LEDGER"));
        assertTrue(api.contains("MindApi.add(\"mind.verify\", Split.LEDGER"));
    }

    @SuppressWarnings("unchecked")
    @Test public void proofsInTheMindDatabase() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(), n = new AtomicLong();
            ProofStore s = new ProofStore(db, t::incrementAndGet, () -> "id" + n.incrementAndGet());
            Constitution c = new Constitution(null);
            Map<String, Object> in = new LinkedHashMap<>(); in.put("action", "helper.apply"); in.put("proof", full());
            Map<String, Object> r = s.propose(c, false, "gaming", in, "sdk=36;dev=x;core=1");
            assertEquals("permitted", r.get("decision"));
            Map<String, Object> v = new LinkedHashMap<>(); v.put("id", r.get("id")); v.put("ok", true); v.put("result", "fps 60");
            try { s.verify("chat", v); throw new AssertionError(); } catch (IllegalArgumentException e) { assertTrue(e.getMessage().contains("proposer")); }
            assertEquals(Boolean.TRUE, s.verify("gaming", v).get("verified"));
            in.put("proof", new LinkedHashMap<>());
            assertEquals("proposal", s.propose(c, false, "gaming", in, "").get("decision"));
            assertEquals("refused", s.propose(c, true, "gaming", new LinkedHashMap<>(Map.of("action", "helper.apply", "proof", full())), "").get("decision"));
            assertEquals("suspension is an unconditional refusal, even with incomplete proof", "refused",
                s.propose(c, true, "gaming", new LinkedHashMap<>(Map.of("action", "helper.apply", "proof", new LinkedHashMap<>())), "").get("decision"));
        }
    }
}
