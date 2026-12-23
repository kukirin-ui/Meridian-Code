package meridian.engine.router;

import static org.junit.Assert.assertEquals;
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
