package meridian.library.learnexport;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.List;

import org.junit.Test;

/** 3.0.00: which work learned in use may train an adapter, and when Core says an adapter is worth training again. */
public class LearnRowsTest {

    @Test public void onlyVerifiedOrJudgedWorkTrains() {
        assertTrue("a result with evidence", LearnRows.trainable("worker-shell", "zip ~/zz", "tar -czf zz.tar.gz zz", "VERIFIED", "", 1));
        assertTrue("the teacher's judged answer", LearnRows.trainable("llm", "what is a LoRA", "a low-rank adapter", "INFERRED", "qwen-teacher", 0.9));
        assertFalse("failed work never", LearnRows.trainable("worker-shell", "rm", "rm -rf ~", "UNVERIFIED", "", 0));
        assertFalse("a writer's own word is not evidence", LearnRows.trainable("chat", "q", "a", "INFERRED", "", 1));
        assertFalse("unknown result", LearnRows.trainable("chat", "q", "a", "UNVERIFIED", "", -1));
        assertFalse("verified but not passed", LearnRows.trainable("chat", "q", "a", "VERIFIED", "", 0.5));
        assertFalse("a weak teacher score", LearnRows.trainable("llm", "q", "a", "INFERRED", "qwen-teacher", 0.5));
        assertTrue("the owner's words stay on the phone", LearnRows.ownWords("chat") && LearnRows.ownWords("nullcloud") && !LearnRows.ownWords("parallel"));
        assertFalse("an empty reply", LearnRows.trainable("chat", "q", " ", "VERIFIED", "", 1));
        assertFalse("a slot must be a slot name", LearnRows.trainable("../x", "q", "a", "VERIFIED", "", 1));
    }

    @Test public void readyLinesBecomeOneNotice() {
        String out = "llm             1500 rows + 120 learned while in use\nready llm 120\nnet   40 new rows waiting (a new version at 100)\nready worker-shell 101\nlearn: pushed\n";
        List<String[]> r = LearnRows.ready(out);
        assertEquals(2, r.size());
        assertArrayEquals(new String[] { "llm", "120" }, r.get(0));
        assertArrayEquals(new String[] { "worker-shell", "101" }, r.get(1));
        String[] n = LearnRows.notice(r);
        assertEquals("2 adapters are worth training again", n[0]);
        assertTrue(n[1].contains("llm +120, worker-shell +101"));
        assertEquals("The llm adapter is worth training again", LearnRows.notice(LearnRows.ready("ready llm 100\n"))[0]);
        assertNull("nothing ready, no notice", LearnRows.notice(LearnRows.ready("net nothing new\nlearn: nothing new to commit\n")));
        assertTrue("a line inside other text does not count", LearnRows.ready("not ready llm 100").isEmpty());
        assertTrue(LearnRows.ready(null).isEmpty());
    }

    @org.junit.Test public void rowsGroupBySlotAndOwnWordsStay() {
        java.util.Map<String, Object> ok = new java.util.LinkedHashMap<>(); ok.put("slot", "worker-shell"); ok.put("prompt", "zip zz"); ok.put("reply", "tar -czf zz.tgz zz"); ok.put("trust", "VERIFIED"); ok.put("reward", 1.0); ok.put("app", "parallel");
        java.util.Map<String, Object> mine = new java.util.LinkedHashMap<>(ok); mine.put("app", "chat");
        java.util.Map<String, StringBuilder> by = LearnRows.group(java.util.Arrays.asList(ok, mine, "x"), new java.util.LinkedHashMap<>());
        assertEquals(1, by.size());
        assertTrue(by.get("worker-shell").toString().contains("\"outcome\":\"pass\""));
        assertEquals(1, by.get("worker-shell").toString().split("\n").length);
    }

    /** the merge runs from Meridian's own place, never from an old clone, and says so when it is not installed */
    @Test public void mergeRunsFromMeridiansOwnPlace() {
        assertTrue(LearnRows.MERGE_SCRIPT.contains("$HOME/.meridian/engine}/learn-merge/script/merge.py"));
        assertFalse("no old folder", LearnRows.MERGE_SCRIPT.contains("300-foundation") || LearnRows.MERGE_SCRIPT.contains("learn_daily"));
        assertTrue(LearnRows.MERGE_SCRIPT.contains("LEARN-MISSING"));
        assertFalse(LearnRows.notice(LearnRows.ready("ready llm 100\n"))[1].contains("300-foundation"));
    }
}
