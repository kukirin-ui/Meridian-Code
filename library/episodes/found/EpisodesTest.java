// found: clean-meridian@5cc46d7 apps/core/android/core/src/test/java/com/meridian/core/mind/EpisodesTest.java, whole file (lines 1-50)
package com.meridian.core.mind;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import org.junit.Test;

/** 3.0.00: an episode's rules: what can be stored, the trust its result earns, and when two are the same. */
public class EpisodesTest {

    @Test public void storeTrustAndSameness() {
        assertNull(Episodes.invalid("code-py", "fix this", "```python\nprint(1)\n```", 1));
        assertNull(Episodes.invalid("chat", "q", "a", Episodes.UNKNOWN));
        assertNotNull("slot must be a slot name", Episodes.invalid("Code PY", "q", "a", 1));
        assertNotNull("prompt is required", Episodes.invalid("chat", " ", "a", 1));
        assertNotNull("reply is required", Episodes.invalid("chat", "q", "", 1));
        assertNotNull("reward over 1", Episodes.invalid("chat", "q", "a", 1.5));
        assertNotNull("too large for one call", Episodes.invalid("chat", new String(new char[Episodes.TEXT_MAX + 1]).replace('\0', 'x'), "a", 1));

        /* only evidence makes an episode verified; a writer's own word never does */
        assertEquals(Kernel.Trust.VERIFIED, Episodes.trust(1, "sandbox:case-7 exit 0"));
        assertEquals(Kernel.Trust.UNVERIFIED, Episodes.trust(0, "termux exit 1"));
        assertEquals(Kernel.Trust.INFERRED, Episodes.trust(0.8, ""));
        assertEquals("blank evidence is no evidence", Kernel.Trust.INFERRED, Episodes.trust(1, " "));
        assertEquals(Kernel.Trust.INFERRED, Episodes.trust(1, null));
        assertEquals(Kernel.Trust.UNVERIFIED, Episodes.trust(Episodes.UNKNOWN, ""));

        /* the same task with the same answer is one episode; spacing and case do not make a new one, another slot does */
        String a = Episodes.key("code-sh", "Make  the backup work", "```termux\nsh b.sh\n```");
        assertEquals(a, Episodes.key("code-sh", "make the backup work ", "```termux\nsh   b.sh\n```"));
        assertNotEquals(a, Episodes.key("fixer-shell", "make the backup work", "```termux\nsh b.sh\n```"));
        assertNotEquals(a, Episodes.key("code-sh", "make the backup work", "```termux\nsh c.sh\n```"));
        assertEquals(64, a.length());
    }

    @Test public void caretakerKeepsWhatWasLearned() {
        long day = Episodes.DAY;
        /* verified and judged work stays for good, however old (Constitution C7) */
        assertNull(Episodes.retireWhy(1, "VERIFIED", 3000 * day));
        assertNull(Episodes.retireWhy(0.8, "INFERRED", 3000 * day));
        /* work that never got a result waits 90 days; failed work stays 180 days as the losing side of a pair */
        assertNull(Episodes.retireWhy(Episodes.UNKNOWN, "UNVERIFIED", 89 * day));
        assertNotNull(Episodes.retireWhy(Episodes.UNKNOWN, "UNVERIFIED", 91 * day));
        assertNull(Episodes.retireWhy(0, "UNVERIFIED", 179 * day));
        assertNotNull(Episodes.retireWhy(0, "UNVERIFIED", 181 * day));
    }
}
