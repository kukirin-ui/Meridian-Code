package com.meridian.core.mind;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.Collections;
import java.util.Map;

import org.junit.Test;

import meridian.library.mind.Split;

/** Survival Mode gates mutations, not reads: callers must still be able to inspect Core while writes are refused. */
public final class MindApiGateTest {
    @Test public void storageGateCountsUtf8BytesNotUtf16Characters() {
        assertEquals(2, MindApi.utf8Length("\u00e9"));
        assertEquals(4, MindApi.utf8Length("\ud83d\ude00"));
        assertEquals(1, MindApi.utf8Length("a"));
    }

    @Test public void readMethodsAreNotWriteGated() {
        MindApi.add("mind.test.read", (c, in, who) -> Collections.<String, Object>emptyMap());
        assertFalse(MindApi.writeRequired("mind.test.read"));
        assertFalse(MindApi.writeRequired("mind.query"));
        assertFalse(MindApi.writeRequired("mind.stats"));
    }

    @Test public void databaseAndPreferenceWritesAreWriteGated() {
        MindApi.add("mind.test.database-write", Split.KNOWLEDGE,
            (c, in, who) -> Collections.<String, Object>emptyMap());
        MindApi.addWrite("mind.test.preference-write",
            (c, in, who) -> Collections.<String, Object>emptyMap());
        assertTrue(MindApi.writeRequired("mind.test.database-write"));
        assertTrue(MindApi.writeRequired("mind.test.preference-write"));
    }

    @Test public void replacingAWriteWithAReadClearsTheWriteClassification() {
        MindApi.addWrite("mind.test.replace", (c, in, who) -> Collections.<String, Object>emptyMap());
        assertTrue(MindApi.writeRequired("mind.test.replace"));
        MindApi.add("mind.test.replace", (c, in, who) -> Collections.<String, Object>emptyMap());
        assertFalse(MindApi.writeRequired("mind.test.replace"));
    }
}
