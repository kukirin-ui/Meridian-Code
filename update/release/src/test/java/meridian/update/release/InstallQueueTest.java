package meridian.update.release;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.junit.Test;

public class InstallQueueTest {
    @Test public void eventsReachRecreatedPageNotStaleFirstPage() {
        InstallQueue q = new InstallQueue();
        List<String> firstPage = new ArrayList<>();
        List<String> secondPage = new ArrayList<>();
        q.attach((kind, json) -> firstPage.add(kind + ":" + json));
        // Page is recreated: a new Update instance attaches a new WebView sink
        q.attach((kind, json) -> secondPage.add(kind + ":" + json));

        List<String> started = new ArrayList<>();
        q.start(Arrays.asList("chat"), "com.meridian.core", id -> "com.meridian." + id, started::add);
        assertEquals(Arrays.asList("chat"), started);

        q.onStatus("chat", InstallQueue.STATUS_SUCCESS, null, false, null, started::add);

        assertTrue("stale first page must not receive events: " + firstPage, firstPage.isEmpty());
        assertEquals(2, secondPage.size());
        assertTrue(secondPage.get(0).startsWith("installed:"));
        assertTrue(secondPage.get(0).contains("\"ok\":true"));
        assertEquals("done:{}", secondPage.get(1));
    }

    @Test public void pendingUserActionWithoutIntentDoesNotStallQueue() {
        InstallQueue q = new InstallQueue();
        List<String> events = new ArrayList<>();
        q.attach((kind, json) -> events.add(kind + ":" + json));

        List<String> started = new ArrayList<>();
        q.start(Arrays.asList("chat", "gaming"), "com.meridian.core", id -> "com.meridian." + id, started::add);
        assertEquals(Arrays.asList("chat"), started);

        // STATUS_PENDING_USER_ACTION with NO confirm intent (null EXTRA_INTENT)
        q.onStatus("chat", InstallQueue.STATUS_PENDING_USER_ACTION, null, false, null, started::add);

        assertEquals("queue must advance to second app", Arrays.asList("chat", "gaming"), started);
        assertEquals(1, events.size());
        assertTrue("must emit failure for stalled app: " + events.get(0),
            events.get(0).startsWith("installed:") && events.get(0).contains("\"app\":\"chat\"") && events.get(0).contains("\"ok\":false"));

        // Finish second app and verify done fires
        q.onStatus("gaming", InstallQueue.STATUS_SUCCESS, null, false, null, started::add);
        assertEquals("done:{}", events.get(events.size() - 1));
    }

    @Test public void aReasonOfSeveralLinesIsStillJson() {
        assertEquals("{\"app\":\"chat\",\"ok\":false,\"msg\":\"a\\u000ab \\\"c\\\"\"}", InstallQueue.resultJson("chat", false, "a\nb \"c\""));
    }
}
