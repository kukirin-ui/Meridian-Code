package meridian.update.release;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class DownloadGateTest {
    @Test public void secondDownloadOfSameFileIsRefusedUntilFirstFinishes() {
        DownloadGate gate = new DownloadGate();
        assertTrue("first download acquires key", gate.tryAcquire("/tmp/meridian-chat.apk"));
        assertFalse("second concurrent download of same file must be refused", gate.tryAcquire("/tmp/meridian-chat.apk"));
        assertTrue("different file can still download", gate.tryAcquire("/tmp/meridian-gaming.apk"));

        gate.release("/tmp/meridian-chat.apk");
        assertTrue("after first finishes, key can be acquired again", gate.tryAcquire("/tmp/meridian-chat.apk"));
    }
}
