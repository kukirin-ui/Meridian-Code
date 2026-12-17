package meridian.bus.link;

import static org.junit.Assert.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;

public class VersionedSnapshotTest {
    @Test public void onlyANewVersionInvalidatesTheCurrentSnapshot() {
        VersionedSnapshot cache = new VersionedSnapshot();
        assertTrue(cache.beginVersion(4));
        assertFalse(cache.beginVersion(4));
        assertEquals(4, cache.expectedVersion());
        assertTrue(cache.beginLoad(4));
        assertTrue(cache.complete(4, "{pack:4}"));
        assertEquals("{pack:4}", cache.take(4));
        assertNull(cache.take(4));
        assertEquals(-1, cache.loadedVersion());
    }

    @Test public void staleWorkerCannotPublishOrClearANewerVersionsLoad() {
        VersionedSnapshot cache = new VersionedSnapshot();
        assertTrue(cache.beginVersion(10));
        assertTrue(cache.beginLoad(10));
        assertTrue(cache.beginVersion(11));
        assertTrue(cache.beginLoad(11));
        assertFalse(cache.complete(10, "stale"));
        assertTrue(cache.isLoading());
        assertEquals(11, cache.expectedVersion());
        assertTrue(cache.complete(11, "current"));
        assertEquals("current", cache.take(11));
    }

    @Test public void emptyOrFailedExtractionCanBeRetried() {
        VersionedSnapshot cache = new VersionedSnapshot();
        assertTrue(cache.beginVersion(2));
        assertTrue(cache.beginLoad(2));
        assertFalse(cache.complete(2, ""));
        assertFalse(cache.isLoading());
        assertTrue(cache.beginLoad(2));
        cache.fail(2);
        assertFalse(cache.isLoading());
        assertTrue(cache.beginLoad(2));
        assertTrue(cache.complete(2, "ready"));
        assertEquals("ready", cache.take(2));
    }

    @Test public void invalidationRejectsLateCompletionAfterMemoryRemap() {
        VersionedSnapshot cache = new VersionedSnapshot();
        assertTrue(cache.beginVersion(7));
        assertTrue(cache.beginLoad(7));
        cache.invalidate();
        assertFalse(cache.complete(7, "from-closed-mapping"));
        assertEquals(-1, cache.expectedVersion());
        assertNull(cache.take(7));
        assertTrue(cache.beginVersion(8));
        assertTrue(cache.beginLoad(8));
        assertTrue(cache.complete(8, "new-map"));
        assertEquals("new-map", cache.take(8));
    }

    @Test public void concurrentVersionChangeCannotBeUndoneByOldWorker() throws Exception {
        final VersionedSnapshot cache = new VersionedSnapshot();
        assertTrue(cache.beginVersion(20));
        assertTrue(cache.beginLoad(20));
        final CountDownLatch start = new CountDownLatch(1);
        final AtomicBoolean staleAccepted = new AtomicBoolean(true);
        Thread old = new Thread(() -> {
            try { start.await(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); return; }
            staleAccepted.set(cache.complete(20, "old"));
        });
        old.start();
        assertTrue(cache.beginVersion(21));
        assertTrue(cache.beginLoad(21));
        start.countDown();
        old.join(2000);
        assertFalse(old.isAlive());
        assertFalse(staleAccepted.get());
        assertTrue(cache.isLoading());
        assertTrue(cache.complete(21, "new"));
        assertEquals("new", cache.take(21));
    }
}
