package meridian.bus.ports;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.HashMap;
import java.util.Map;

import org.junit.Test;

/** Core's writer and the apps' reader are one layout: versions per section, CRC checked, a torn write never read as whole. */
public class MirrorLayoutTest {
    @Test public void writtenThenReadSectionVersionsMoveOnlyWhenTheTextDoes() {
        ByteBuffer b = ByteBuffer.allocate(1 << 16).order(ByteOrder.LITTLE_ENDIAN);
        MirrorLayout.Writer w = new MirrorLayout.Writer(b);
        assertEquals("", MirrorLayout.section(b, "cards"));
        Map<String, String> s = new HashMap<>(); s.put("cards", "[{\"id\":\"a\"}]"); s.put("fixes", "[]");
        assertEquals(1, w.write(s));
        assertEquals("[{\"id\":\"a\"}]", MirrorLayout.section(b, "cards"));
        assertTrue(MirrorLayout.index(b).startsWith("{\"version\":1,\"sections\":{\"cards\":1,\"fixes\":1"));
        Map<String, String> t = new HashMap<>(); t.put("fixes", "[{\"id\":\"F-1\"}]");
        assertEquals(2, w.write(t));
        String idx = MirrorLayout.index(b);
        assertTrue(idx, idx.contains("\"cards\":1") && idx.contains("\"fixes\":2"));
        assertEquals("[{\"id\":\"a\"}]", MirrorLayout.section(b, "cards"));        /* left out: kept */
        b.putInt(4, b.getInt(4) + 1);                                              /* Core is writing */
        assertEquals("", MirrorLayout.section(b, "cards"));
        b.putInt(4, b.getInt(4) + 1);
        int off = b.getInt(16 + 4); b.put(off + 2, (byte) 'X');                    /* bytes that are not what Core wrote */
        assertEquals("", MirrorLayout.section(b, "cards"));
    }

    @Test(expected = IllegalStateException.class) public void tooBigIsRefused() {
        MirrorLayout.Writer w = new MirrorLayout.Writer(ByteBuffer.allocate(MirrorLayout.DATA + 8));
        Map<String, String> s = new HashMap<>(); s.put("cards", "[\"0123456789\"]");
        w.write(s);
    }
}
