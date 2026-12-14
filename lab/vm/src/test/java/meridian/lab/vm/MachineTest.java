package meridian.lab.vm;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.junit.Test;

public class MachineTest {
    /** a hypervisor that boots at once; its VM prints one console line and keeps the events to fire later */
    static final class Fake implements Machine.Hypervisor {
        final List<Machine.Events> events = new ArrayList<>();
        Exception fail;
        int stops;
        public Machine.Vm boot(Machine.Spec spec, Machine.Events e) throws Exception {
            if (fail != null) throw fail;
            events.add(e);
            return new Machine.Vm() {
                public InputStream console() { return new ByteArrayInputStream("Welcome to Alpine\n".getBytes(StandardCharsets.UTF_8)); }
                public InputStream log() { return null; }
                public void stop() { stops++; }
            };
        }
    }

    static final Machine.Threads INLINE = (name, r) -> r.run();
    static final Machine.Spec SPEC = new Machine.Spec("g", "/k", "/i", Collections.singletonList("console=ttyS0"), 256);

    @SuppressWarnings("unchecked")
    static String text(Console c) {
        StringBuilder b = new StringBuilder();
        for (Map<String, Object> l : (List<Map<String, Object>>) c.since(0, 100).get("lines")) b.append(l.get("text")).append('\n');
        return b.toString();
    }

    @Test(timeout = 30000)
    public void aVmRunsPrintsItsConsoleAndStopsWhenAsked() {
        Fake hv = new Fake();
        Console c = new Console();
        Machine m = new Machine(hv, c, INLINE);
        List<String> seen = new ArrayList<>();
        m.watch((p, why) -> seen.add(p.name()));
        assertTrue(m.start(SPEC));
        assertEquals(Machine.Phase.RUNNING, m.phase());
        assertFalse("a second VM while one runs", m.start(SPEC));
        assertTrue(text(c).contains("Welcome to Alpine"));
        assertTrue(m.stop());
        assertEquals(1, hv.stops);
        assertEquals(Machine.Phase.STOPPED, m.phase());
        assertEquals("[STARTING, RUNNING, STOPPING, STOPPED]", seen.toString());
        assertFalse("nothing left to stop", m.stop());
    }

    @Test(timeout = 30000)
    public void androidsStopReasonEndsItInWords() {
        Fake hv = new Fake();
        Machine m = new Machine(hv, new Console(), INLINE);
        m.start(SPEC);
        hv.events.get(0).stopped(5);
        assertEquals(Machine.Phase.STOPPED, m.phase());
        assertTrue(((String) m.status().get("why")).contains("rebooted"));
        hv.events.get(0).error(1, "late");   /* a second end of the same VM changes nothing */
        assertEquals(Machine.Phase.STOPPED, m.phase());
    }

    @Test(timeout = 30000)
    public void aCallbackFromAnOlderVmDoesNotEndTheNewOne() {
        Fake hv = new Fake();
        Machine m = new Machine(hv, new Console(), INLINE);
        m.start(SPEC);
        m.stop();
        m.start(SPEC);
        hv.events.get(0).stopped(6);
        assertEquals(Machine.Phase.RUNNING, m.phase());
        hv.events.get(1).error(3, "bad config");
        assertEquals(Machine.Phase.FAILED, m.phase());
        assertEquals("invalid payload config: bad config", m.status().get("why"));
    }

    @Test(timeout = 30000)
    public void aRefusedBootFailsWithAndroidsReasonAndAllowsTheNextTry() {
        Fake hv = new Fake();
        hv.fail = new SecurityException("USE_CUSTOM_VIRTUAL_MACHINE not granted");
        Machine m = new Machine(hv, new Console(), INLINE);
        assertTrue(m.start(SPEC));
        assertEquals(Machine.Phase.FAILED, m.phase());
        assertTrue(((String) m.status().get("why")).contains("not granted"));
        hv.fail = null;
        assertTrue(m.start(SPEC));
        assertEquals(Machine.Phase.RUNNING, m.phase());
    }

    @Test(timeout = 30000)
    public void aVmWhoseReaderIsRefusedIsStoppedNotLeftToHang() {
        Fake hv = new Fake();
        Machine m = new Machine(hv, new Console(), (name, r) -> { throw new IllegalStateException("lab.vm.streams is full"); });
        assertTrue(m.start(SPEC));
        assertEquals(Machine.Phase.FAILED, m.phase());
        assertTrue(((String) m.status().get("why")).contains("lab.vm.streams is full"));
        assertEquals(1, hv.stops);
    }
}
