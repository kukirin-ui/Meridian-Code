// found: clean-meridian@5cc46d7 apps/core/android/core/src/test/java/com/meridian/core/mind/LearnExportTest.java, whole file (lines 1-44)
package com.meridian.core.mind;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.List;

import org.junit.Test;

/** 3.0.00: which work learned in use may train an adapter, and when Core says an adapter is worth training again. */
public class LearnExportTest {

    @Test public void onlyVerifiedOrJudgedWorkTrains() {
        assertTrue("a result with evidence", LearnExport.trainable("worker-shell", "zip ~/zz", "tar -czf zz.tar.gz zz", "VERIFIED", "", 1));
        assertTrue("the teacher's judged answer", LearnExport.trainable("llm", "what is a LoRA", "a low-rank adapter", "INFERRED", "qwen-teacher", 0.9));
        assertFalse("failed work never", LearnExport.trainable("worker-shell", "rm", "rm -rf ~", "UNVERIFIED", "", 0));
        assertFalse("a writer's own word is not evidence", LearnExport.trainable("chat", "q", "a", "INFERRED", "", 1));
        assertFalse("unknown result", LearnExport.trainable("chat", "q", "a", "UNVERIFIED", "", Episodes.UNKNOWN));
        assertFalse("verified but not passed", LearnExport.trainable("chat", "q", "a", "VERIFIED", "", 0.5));
        assertFalse("a weak teacher score", LearnExport.trainable("llm", "q", "a", "INFERRED", "qwen-teacher", 0.5));
        assertTrue("the owner's words stay on the phone", LearnExport.ownWords("chat") && LearnExport.ownWords("nullcloud") && !LearnExport.ownWords("parallel"));
        assertFalse("an empty reply", LearnExport.trainable("chat", "q", " ", "VERIFIED", "", 1));
        assertFalse("a slot must be a slot name", LearnExport.trainable("../x", "q", "a", "VERIFIED", "", 1));
    }

    @Test public void readyLinesBecomeOneNotice() {
        String out = "llm             1500 rows + 120 learned while in use\nready llm 120\nnet   40 new rows waiting (a new version at 100)\nready worker-shell 101\nlearn: pushed\n";
        List<String[]> r = LearnExport.ready(out);
        assertEquals(2, r.size());
        assertArrayEquals(new String[] { "llm", "120" }, r.get(0));
        assertArrayEquals(new String[] { "worker-shell", "101" }, r.get(1));
        String[] n = LearnExport.notice(r);
        assertEquals("2 adapters are worth training again", n[0]);
        assertTrue(n[1].contains("llm +120, worker-shell +101"));
        assertEquals("The llm adapter is worth training again", LearnExport.notice(LearnExport.ready("ready llm 100\n"))[0]);
        assertNull("nothing ready, no notice", LearnExport.notice(LearnExport.ready("net nothing new\nlearn: nothing new to commit\n")));
        assertTrue("a line inside other text does not count", LearnExport.ready("not ready llm 100").isEmpty());
        assertTrue(LearnExport.ready(null).isEmpty());
    }
}
