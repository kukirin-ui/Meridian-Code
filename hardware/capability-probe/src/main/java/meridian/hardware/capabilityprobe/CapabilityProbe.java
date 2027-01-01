// SPDX-License-Identifier: GPL-3.0-or-later
package meridian.hardware.capabilityprobe;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Pure capability probe. Never invents a value.
 * Missing or unreadable input stays status=unknown.
 */
public final class CapabilityProbe {
    private CapabilityProbe() {}

    public static Map<String, Object> probe(Map<String, Object> raw) {
        if (raw == null) raw = Map.of();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("schema", "meridian.capability.v1");

        Map<String, Object> ram = new LinkedHashMap<>();
        ram.put("totalMb", num(raw.get("ramTotalMb")));
        ram.put("freeMb", num(raw.get("ramFreeMb")));
        ram.put("usedPct", pressure(ram));
        out.put("ram", ram);

        out.put("avf", boolish(raw.get("avfSupported")));

        Map<String, Object> backends = new LinkedHashMap<>();
        backends.put("vulkan", boolish(raw.get("vulkanPresent")));
        backends.put("opencl", boolish(raw.get("openclPresent")));
        backends.put("npu", boolish(raw.get("npuPresent")));
        backends.put("cpu", observed(true));
        out.put("backends", backends);

        out.put("thermalC", num(raw.get("thermalC")));
        out.put("processLimit", num(raw.get("processLimit")));
        out.put("page16k", boolish(raw.get("page16k")));
        out.put("socFamily", str(raw.get("socFamily")));

        Map<String, Object> degraded = new LinkedHashMap<>();
        Object avf = out.get("avf");
        boolean avfYes = isObservedTrue(avf);
        degraded.put("labsAvf", observed(!avfYes));
        Object total = ((Map<?, ?>) ram.get("totalMb")).get("value");
        if (total instanceof Number && ((Number) total).doubleValue() < 8000) {
            degraded.put("largeModels", observed(true));
        } else {
            degraded.put("largeModels", unknown());
        }
        out.put("degraded", degraded);
        return out;
    }

    private static Map<String, Object> unknown() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("value", null);
        m.put("status", "unknown");
        return m;
    }

    private static Map<String, Object> observed(Object v) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("value", v);
        m.put("status", "observed");
        return m;
    }

    private static Map<String, Object> num(Object raw) {
        if (raw == null) return unknown();
        try {
            double n = raw instanceof Number ? ((Number) raw).doubleValue() : Double.parseDouble(raw.toString());
            if (!Double.isFinite(n) || n < 0) return unknown();
            return observed(n);
        } catch (Exception e) {
            return unknown();
        }
    }

    private static Map<String, Object> boolish(Object raw) {
        if (raw == null) return unknown();
        if (raw instanceof Boolean) return observed(raw);
        String s = raw.toString().trim().toLowerCase();
        if ("true".equals(s) || "1".equals(s)) return observed(true);
        if ("false".equals(s) || "0".equals(s)) return observed(false);
        return unknown();
    }

    private static Map<String, Object> str(Object raw) {
        if (!(raw instanceof String) || ((String) raw).trim().isEmpty()) return unknown();
        return observed(((String) raw).trim());
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> pressure(Map<String, Object> ram) {
        Map<String, Object> total = (Map<String, Object>) ram.get("totalMb");
        Map<String, Object> free = (Map<String, Object>) ram.get("freeMb");
        if (!"observed".equals(total.get("status")) || !"observed".equals(free.get("status"))) return unknown();
        double t = ((Number) total.get("value")).doubleValue();
        double f = ((Number) free.get("value")).doubleValue();
        if (t <= 0) return unknown();
        double pct = ((t - f) / t) * 100;
        if (pct < 0 || pct > 100) return unknown();
        return observed((int) Math.round(pct));
    }

    private static boolean isObservedTrue(Object field) {
        if (!(field instanceof Map)) return false;
        Map<?, ?> m = (Map<?, ?>) field;
        return "observed".equals(m.get("status")) && Boolean.TRUE.equals(m.get("value"));
    }
}
