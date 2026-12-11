package meridian.library.query;

import static org.junit.Assert.assertEquals;

import java.util.List;
import java.util.function.ToIntFunction;

import org.junit.Test;

/** How a question becomes word groups: phrases, Croatian roots, English synonyms, case endings, no repeats. */
public class QueryTest {
    static final ToIntFunction<String> NONE = w -> 0;

    static String show(List<List<Query.Word>> g) { return g.toString(); }

    @Test public void aPhraseAddsItsGroupAndStopWordsAddNothing() {
        assertEquals("[[fail*0.9, error*0.9, broken*0.9]]", show(Query.groups("ne radi", NONE)));
    }

    @Test public void aCroatianRootBringsTheEnglishCardWords() {
        assertEquals("[[baterija*1.0, battery*0.9]]", show(Query.groups("baterija", NONE)));
    }

    @Test public void anEnglishWordBringsItsSynonymsWithALowerWeight() {
        assertEquals("[[oom*1.0, memory*0.7, ram*0.7]]", show(Query.groups("OOM", NONE)));
    }

    @Test public void theSameGroupIsAddedOnce() {
        assertEquals(1, Query.groups("oom oom", NONE).size());
    }

    @Test public void aCaseEndingOnAKnownWordIsThatWord() {
        ToIntFunction<String> df = w -> w.equals("termux") ? 3 : 0;
        assertEquals("[[termuxu*1.0]]", show(Query.groups("termuxu", NONE)));
        assertEquals("[[termux*1.0]]", show(Query.groups("termuxu", df)));
    }
}
