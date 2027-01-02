// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.probe;

import android.app.ActivityManager;
import android.content.Context;
import android.content.pm.PackageManager;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Android bridge for the pure CapabilityProbe.
 * Collects only what it can read. Missing values stay absent (probe treats them as unknown).
 * Thermal zones and NPU detection are left as TODOs until device evidence exists.
 */
public final class CapabilityBridge {
    private CapabilityBridge() {}

    /**
     * @return raw readings suitable for meridian.hardware.capabilityprobe.CapabilityProbe.probe
     */
    public static Map<String, Object> collect(Context context) {
        Map<String, Object> raw = new LinkedHashMap<>();
        if (context == null) return raw;

        // RAM via ActivityManager (physical)
        try {
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                if (mi.totalMem > 0) {
                    raw.put("ramTotalMb", mi.totalMem / (1024 * 1024));
                    raw.put("ramFreeMb", mi.availMem / (1024 * 1024));
                }
            }
        } catch (Throwable ignored) { /* stay unknown */ }

        // AVF feature flag
        try {
            PackageManager pm = context.getPackageManager();
            boolean avf = pm.hasSystemFeature("android.software.virtualization_framework");
            raw.put("avfSupported", avf);
        } catch (Throwable ignored) { /* stay unknown */ }

        // TODO(device): thermal headroom from HardwarePropertiesManager or thermal zones
        // TODO(device): Vulkan / OpenCL / NPU presence without root
        // TODO(device): 16 KB page alignment check
        // TODO(device): SoC family from existing gensoc / cpu-clusters data

        return raw;
    }
}
