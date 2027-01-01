// SPDX-License-Identifier: GPL-3.0-or-later
package meridian.hardware.capabilityprobe;

import org.junit.Test;
import java.util.Map;
import static org.junit.Assert.*;

public class CapabilityProbeTest {
    @SuppressWarnings("unchecked")
    @Test
    public void emptyStaysUnknownExceptCpu() {
        Map<String, Object> c = CapabilityProbe.probe(null);
        assertEquals("meridian.capability.v1", c.get("schema"));
        Map<String, Object> ram = (Map<String, Object>) c.get("ram");
        assertEquals("unknown", ((Map<?, ?>) ram.get("totalMb")).get("status"));
        Map<String, Object> backends = (Map<String, Object>) c.get("backends");
        assertEquals(true, ((Map<?, ?>) backends.get("cpu")).get("value"));
        assertEquals("unknown", ((Map<?, ?>) backends.get("npu")).get("status"));
    }

    @SuppressWarnings("unchecked")
    @Test
    public void validReadingsAreObserved() {
        Map<String, Object> raw = Map.of(
            "ramTotalMb", 12288,
            "ramFreeMb", 4096,
            "avfSupported", true,
            "npuPresent", true,
            "socFamily", "exynos-2600"
        );
        Map<String, Object> c = CapabilityProbe.probe(raw);
        Map<String, Object> ram = (Map<String, Object>) c.get("ram");
        assertEquals(12288.0, ((Map<?, ?>) ram.get("totalMb")).get("value"));
        assertEquals(67, ((Map<?, ?>) ram.get("usedPct")).get("value"));
        assertEquals(true, ((Map<?, ?>) c.get("avf")).get("value"));
        assertEquals("exynos-2600", ((Map<?, ?>) c.get("socFamily")).get("value"));
    }

    @Test
    public void garbageDoesNotBecomeNumbers() {
        Map<String, Object> raw = Map.of("ramTotalMb", "abc", "thermalC", -1);
        Map<String, Object> c = CapabilityProbe.probe(raw);
        assertEquals("unknown", ((Map<?, ?>) ((Map<?, ?>) c.get("ram")).get("totalMb")).get("status"));
        assertEquals("unknown", ((Map<?, ?>) c.get("thermalC")).get("status"));
    }
}
