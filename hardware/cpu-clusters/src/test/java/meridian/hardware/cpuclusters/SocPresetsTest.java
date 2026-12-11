package meridian.hardware.cpuclusters;

import static org.junit.Assert.*;

import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;
import meridian.kernel.json.Json;
import org.junit.Test;

/** DUPLICATES.md C4: per-SoC facts live in conf/soc-presets.json only, every value says where it came from */
public final class SocPresetsTest {
    static String read(String p) throws Exception { return Files.readString(Paths.get(p)); }

    @SuppressWarnings("unchecked")
    @Test public void everyValueSaysWhereItCameFrom() throws Exception {
        String json = read("conf/soc-presets.json");
        Map<String, Object> d = (Map<String, Object>) Json.parse(json);
        Map<String, Object> sources = (Map<String, Object>) d.get("sources");
        List<SocPresets.Soc> list = SocPresets.of(json);
        assertTrue(list.size() >= 10);
        for (SocPresets.Soc s : list) {
            assertNotNull(s.id + " has a note", s.entry.get("note"));
            for (Map.Entry<String, Object> f : s.entry.entrySet()) {
                if (!(f.getValue() instanceof List)) continue;
                String how = String.valueOf(((List<?>) f.getValue()).get(1));
                if (how.startsWith("src:")) assertTrue(s.id + "." + f.getKey() + " names a source that is listed: " + how, sources.containsKey(how.substring(4)));
                else assertTrue(s.id + "." + f.getKey() + " is a source or a stated rule: " + how, how.startsWith("rule:") && how.length() > 8);
            }
            Object b = s.entry.get("build");
            if (b != null) assertTrue(s.id + ".build names a source", sources.containsKey(String.valueOf(((Map<String, Object>) b).get("src"))));
        }
    }

    @Test public void thePhoneIsMatchedByItsSocOrGpu() throws Exception {
        List<SocPresets.Soc> list = SocPresets.of(read("conf/soc-presets.json"));
        SocPresets.Soc s26 = SocPresets.match(list, "s5e9965 s5e9965 erd9965 samsung | Samsung Xclipse 960");
        assertEquals("exynos2600", s26.id);
        assertEquals("3", s26.value("threads"));
        assertEquals("off", s26.value("fa"));
        assertEquals("sd8elite", SocPresets.match(list, "SM8750 | Adreno (TM) 830").id);
        assertNull(SocPresets.match(list, "unknown | unknown"));
    }

    /** the S26's numbers once: not in the model table, not repeated in Tweaks' presets (which take the set by id) */
    @Test public void aDeviceFactIsInOneFileOnly() throws Exception {
        String table = read("../../engine/proven-settings/conf/baselines.json"), tweaks = read("../../engine/build-manager/web/tweaks-pro.js");
        assertFalse("the model table holds no device measurement", table.matches("(?s).*\"(THREADS|NGL|CTX|KV)\"[^}]*(S26|Exynos|Xclipse).*"));
        assertTrue("Tweaks names the S26 set by its SoC id", tweaks.contains("{ soc: \"exynos2600\", builtin: true }"));
        assertFalse("Tweaks does not repeat the S26 set", tweaks.contains("Alen S26 (measured)") || tweaks.contains("armv8.6-a+fp16\", native: false, kleidi: false"));
    }
}
