package meridian.core.work;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public final class IdleCallbackTest {
    @Test
    public void aLaterServiceCallbackReplacesTheWakeWithoutCallback() {
        IdleCallback idle = new IdleCallback();
        Runnable service = () -> { };
        idle.set(null);       // Wake started the shared reader without owning service completion.
        idle.set(service);    // WorkService later registers the callback.
        idle.set(null);       // Another Wake renewal must not erase it.
        assertEquals(service, idle.take());
        assertNull(idle.take());
    }

    @Test
    public void theLatestServiceOwnsCompletionAndItRunsOnlyOnce() {
        IdleCallback idle = new IdleCallback();
        Runnable oldService = () -> { };
        Runnable currentService = () -> { };
        idle.set(oldService);
        idle.set(currentService);
        assertEquals(currentService, idle.take());
        assertNull(idle.take());
    }
}
