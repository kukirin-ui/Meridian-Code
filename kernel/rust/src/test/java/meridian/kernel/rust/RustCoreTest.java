package meridian.kernel.rust;

import static org.junit.Assert.*;

import org.junit.Test;

/** the bridge on the JVM (the host build of libmeridian_jni): each entry point, the state.json round trip and the errors */
public class RustCoreTest {
    static final String TURN = "{\"turn\":{\"atMs\":1,\"ms\":2000,\"voicedRatio\":0.5,\"levelDb\":-30,\"snrDb\":20,\"clipped\":0,\"pausesMs\":[300],\"decision\":\"ACCEPT\",\"reasons\":[]}}";

    @Test public void aLearnerKeepsItsStateAcrossAClose() {
        String saved;
        try (RustCore.Learner l = new RustCore.Learner("{}", "")) {
            assertEquals("{\"decision\":\"ACCEPT\"}", l.call("observe", TURN));
            l.call("approve", "{\"key\":\"riseDb\",\"value\":9,\"atMs\":2}");
            saved = l.call("state", "");
        }
        try (RustCore.Learner l = new RustCore.Learner("", saved)) {
            assertEquals(saved, l.call("state", ""));
            assertEquals("{\"revision\":1,\"pending\":0,\"ledger\":2,\"applied\":{\"riseDb\":9}}", l.call("status", ""));
        }
    }

    @Test public void badInputIsAnIllegalArgumentWithTheJavaMessage() {
        try { RustCore.call("mindRank", "{\"caller\":\"chat\",\"actions\":[],\"seed\":1}"); fail(); }
        catch (IllegalArgumentException e) { assertEquals("actions: 1 to 32 names", e.getMessage()); }
        try { RustCore.learnerCall(-5, "state", ""); fail(); }
        catch (IllegalArgumentException e) { assertEquals("no learner -5", e.getMessage()); }
        try { new RustCore.Learner("{}", "{\"profile\":1}"); fail(); }
        catch (IllegalArgumentException e) { assertEquals("state has no profile", e.getMessage()); }
        try { RustCore.call("cardQuery", "not json"); fail(); }
        catch (IllegalArgumentException e) { assertTrue(e.getMessage().startsWith("arguments are not JSON")); }
    }

    @Test public void theFixLibrarysWordsCarryNoSearchSyntax() {
        assertEquals("{\"match\":\"nameerror* OR or* OR near*\",\"terms\":[\"nameerror\",\"or\",\"near\"]}",
            RustCore.call("cardQuery", "{\"q\":\"NameError: \\\"x\\\" OR (y*) NEAR -- \u0107\"}"));
    }
}
