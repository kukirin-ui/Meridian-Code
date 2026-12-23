package meridian.engine.router;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Recorded answers the page gets when it asks Core. The numbers are the rules' own, not copied here. */
public final class AskTest {
    @Test public void speedIsTheMeasuredOne() {
        String q = "{\"model\":{\"id\":\"m\",\"name\":\"chat\",\"file\":\"a.gguf\",\"bytes\":800,\"benchRuns\":[{\"tg\":10,\"mode\":\"cpu\",\"at\":5}]},\"ngl\":0}";
        assertEquals("{\"tg\":10,\"measured\":true,\"basis\":\"measured (speed test)\",\"backend\":\"CPU\"}", Ask.answer("engine.speed", q));
    }

    @Test public void bytesPerTokenIsTheFile() {
        assertEquals("{\"bytes\":800}", Ask.answer("engine.speed", "{\"op\":\"bytes\",\"model\":{\"bytes\":800,\"name\":\"chat\",\"file\":\"a.gguf\"}}"));
    }

    @Test public void fitLeavesAShortMessage() {
        assertEquals("{\"est\":4,\"room\":200,\"ctx\":100,\"reply\":10,\"cut\":false,\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}]}",
            Ask.answer("engine.fit", "{\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}],\"ctx\":100,\"n\":10,\"overhead\":10}"));
    }

    @Test public void aMessageIsWeighedBeforeAnyModelSeesIt() {
        assertTrue(Ask.answer("engine.weigh", "{\"text\":\"bok, kako si?\"}").contains("\"need\":1"));
        assertTrue(Ask.answer("engine.weigh", "{\"text\":\"što je kernel?\"}").contains("\"need\":2"));
        String hard = Ask.answer("engine.weigh", "{\"text\":\"design a lock-free queue in rust, prove it is correct and optimize it\",\"judged\":["
            + "{\"text\":\"prove this lock-free queue in rust is correct\",\"model\":\"Small\",\"pass\":false}]}");
        assertTrue(hard, (hard.contains("\"need\":3") || hard.contains("\"need\":4")) && hard.contains("\"model\":\"Small\"") && hard.contains("\"seen\":1") && hard.contains("\"passed\":0"));
    }

    @Test public void anAnswerThatIsNoneIsSeenWithoutAModel() {
        assertEquals("{\"ok\":true,\"weak\":true,\"why\":\"said it does not know\"}", Ask.answer("engine.judge", "{\"question\":\"who made it?\",\"reply\":\"Nažalost, ne znam.\",\"need\":2}"));
        assertEquals("{\"ok\":true,\"weak\":false,\"why\":\"\"}", Ask.answer("engine.judge", "{\"question\":\"who made it?\",\"reply\":\"Alen did.\",\"need\":2}"));
    }

    /** a 28-layer model of 3 GB; its KV cache at f16 is about 0.44 MB a token */
    static String ask(String more) {
        return "{\"bytes\":3000000000,\"params\":4,\"ctk\":\"f16\",\"spec\":\"off\",\"gpuShare\":1,\"meta\":{\"arch\":\"qwen3\",\"layers\":28,\"embd\":2048,\"heads\":16,\"nKv\":16,\"keyLen\":128,\"valLen\":128,\"trainCtx\":40960}," + more + "}";
    }
    static double field(String json, String k) { java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"" + k + "\":(-?[0-9.E]+)").matcher(json); assertTrue(json, m.find()); return Double.parseDouble(m.group(1)); }

    @Test public void theScreenGetsTheOneFitsWord() {
        String roomy = Ask.answer("engine.memory", ask("\"ctx\":4096,\"freeBytes\":16000000000")), full = Ask.answer("engine.memory", ask("\"ctx\":4096,\"freeBytes\":2000000000"));
        assertTrue(roomy, roomy.contains("\"status\":\"FIT\"")); assertTrue(full, full.contains("\"status\":\"NO_FIT\""));
        assertFalse("nobody read the memory: no word", Ask.answer("engine.memory", ask("\"ctx\":4096")).contains("status"));
        String size = Ask.answer("engine.memory", "{\"bytes\":3000000000,\"params\":4,\"ctx\":4096,\"freeBytes\":16000000000}");
        assertTrue("no header: judged by its size, by the same rule: " + size, size.contains("\"status\":\"FIT\""));
    }

    @Test public void theRoomIsTheLargestContextThatFits() {
        String r = Ask.answer("engine.room", ask("\"ctx\":4096,\"trainCtx\":40960,\"freeBytes\":32000000000"));
        assertEquals(r, 32768, field(r, "ctx"), 0);
        double ctx = 0, was = 0;
        for (long free = 5; free <= 16; free++) { ctx = field(Ask.answer("engine.room", ask("\"ctx\":4096,\"trainCtx\":40960,\"freeBytes\":" + free * 1000000000L)), "ctx"); assertTrue("more memory never gives less", ctx >= was); was = ctx; }
        assertTrue(ctx > 4096);
        assertEquals("nobody read the memory", 0, field(Ask.answer("engine.room", ask("\"ctx\":4096")), "ctx"), 0);
    }

    @Test public void theCacheIsHalvedOnlyWhenThatHelpsAndMayBeDone() {
        /* find the free memory where f16 is not a fit any more and q8_0 is */
        String tight = null;
        for (long mb = 3000; mb < 20000 && tight == null; mb += 100) {
            String q = "\"ctx\":8192,\"lower\":true,\"freeBytes\":" + mb * 1048576L, r = Ask.answer("engine.room", ask(q));
            if (r.contains("\"ctk\":\"q8_0\"") && field(r, "ctx") > 0) tight = q;
        }
        assertNotNull("somewhere the smaller cache is what makes it fit", tight);
        assertTrue("the owner's own choice stays", Ask.answer("engine.room", ask(tight.replace("true", "false"))).contains("\"ctk\":\"f16\""));
        assertTrue(Ask.answer("engine.room", ask("\"ctx\":8192,\"lower\":true,\"freeBytes\":32000000000")).contains("\"ctk\":\"f16\""));
    }

    @Test public void theOptimizerAnswersThroughCore() {
        String r = Ask.answer("engine.tune", "{\"goal\":\"speed\",\"now\":{\"backend\":\"cpu\",\"threads\":4,\"cores\":\"6-9\"}}");
        assertTrue(r, r.contains("\"do\":\"run\"") && r.contains("-ngl 0 -C 0x3C0 -t 4 -p 512 -n 64 -d 0,2048"));
        assertTrue(Ask.answer("engine.tune", "{\"op\":\"nothing\"}").contains("\"ok\":false"));
    }

    @Test public void tokensAreCharactersOverThreePointTwo() {
        assertEquals("{\"tokens\":4}", Ask.answer("engine.tokens", "{\"chars\":10}"));
    }

    @Test public void learnRefusesAnEmptyCard() {
        assertEquals("{\"allow\":false,\"reason\":\"invalid card JSON\",\"domains\":0}", Ask.answer("engine.learn", ""));
    }

    @Test public void pulseSaysNeverWhenADailyStationHasNotRun() {
        assertEquals("{\"state\":\"NEVER\",\"sentence\":\"Search has never run on this phone (it should run every day).\"}",
            Ask.answer("engine.pulse", "{\"runs\":\"daily\",\"everyMin\":1440,\"now\":100000000,\"upMs\":200000000,\"name\":\"Search\"}"));
    }

    @Test public void packSizeFollowsTheModel() {
        assertEquals("{\"size\":\"mini\"}", Ask.answer("engine.pack", "{\"op\":\"size\",\"b\":1}"));
        assertEquals("{\"size\":\"small\"}", Ask.answer("engine.pack", "{\"op\":\"size\",\"b\":3}"));
        assertEquals("{\"size\":\"full\"}", Ask.answer("engine.pack", "{\"op\":\"size\",\"b\":8}"));
    }

    @Test public void packSearchNamesACard() {
        String s = Ask.answer("engine.pack", "{\"op\":\"search\",\"q\":\"termux pkg install\",\"k\":1,\"app\":\"parallel\"}");
        assertTrue(s.startsWith("{\"hits\":[{\"id\":"));
        assertTrue(s.contains("\"ref\":"));
    }

    @Test public void aShortHelloIsNotATask() {
        assertEquals("{\"task\":false}", Ask.answer("engine.pack", "{\"op\":\"task\",\"q\":\"hi\"}"));
    }
}
