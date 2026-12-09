package com.meridian.shell;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.ConfigurationInfo;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.TrafficStats;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.os.StatFs;
import android.os.SystemClock;
import android.provider.Settings;
import android.telephony.SignalStrength;
import android.telephony.TelephonyManager;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.WindowManager;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.io.InputStreamReader;
import java.lang.reflect.Method;
import java.net.InetAddress;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.hardware.battery.BatteryTemp;
import meridian.hardware.system.SysFiles;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Deck's phone readings: probe, status, signalBars, networkName, networkPosture, sysRead,
 * deviceFacts, installedApps, batteryTemp. JSON keys are the smali const-strings.
 * sysRead is SysFiles (the old Sys.read). batteryTemp is BatteryTemp (tenths of a degree, -1000 unknown).
 * Meminfo here is memTotal/memFree/swapTotal/swapFree/memCached/memBuffers/memRaw, not PhoneTlm.
 */
public final class GamingRead {
    final Context ctx;

    /** MainActivity.n / o: last full probe text, and the millis it was taken. A repeat inside 80 ms reuses it. */
    String probeJson = "";
    long probeAt = 0;
    /** MainActivity.r: how many scaling_cur_freq files the previous coresLive saw. The probe reports the previous count. */
    int cores = 0;
    /** MainActivity.q / p: previous /proc/stat total and idle, -1 before the first read. */
    long cpuTotal = -1;
    long cpuIdle = -1;
    /** MainActivity.E / F: last gpu clock path and last gpu load path. */
    String gpuHzPath = "";
    String gpuLoadPath = "";
    /** MainActivity.s t u v w x y G: smoothed byte rates and which counter they came from. */
    long rxBase = -1;
    long txBase = -1;
    long netAt = 0;
    double rxRate = 0;
    double txRate = 0;
    boolean netClosed = false;
    int zeroStreak = 0;
    int netSource = -1;
    /** MainActivity.m: device facts, kept after the first successful read. */
    JSONObject facts;
    /** MainActivity.C / D: last thermal-headroom sample, and the sample (-1 until one exists). */
    long headAt = 0;
    float headroom = -1f;

    static volatile boolean propTried;
    static volatile Method propGet;

    static final String[] FACT_KEYS = {
        "brand", "device", "board", "maker", "hardware", "soc", "egl", "vulkan", "renderer",
        "glVersion", "glVendor", "platform", "abi", "sdk", "patch", "buildId", "built", "oneui",
        "fingerprint", "gpu", "ramType", "ufs"
    };

    public GamingRead(Context ctx) { this.ctx = ctx; }

    /** Deck.probe. A repeat within 80 ms returns the cached object with fresh rx, tx, netClosed, linkDown, linkUp. */
    public String probe() {
        try {
            long now = System.currentTimeMillis();
            double[] rates = netRates();
            long[] link = linkBytes();
            if (probeJson.length() > 0 && now - probeAt < 0x50L) {
                JSONObject o = new JSONObject(probeJson);
                o.put("rx", rates[0]);
                o.put("tx", rates[1]);
                o.put("netClosed", netClosed);
                o.put("linkDown", link[0]);
                o.put("linkUp", link[1]);
                return o.toString();
            }
            JSONObject known = facts();
            JSONObject o = new JSONObject();
            o.put("cpuPct", cpuPct());
            String load = GamingBench.firstLine("/proc/loadavg");
            int sp = load.indexOf(' ');
            o.put("load1", sp > 0 ? load.substring(0, sp) : load);
            o.put("cores", cores);
            o.put("coresLive", coresLive());
            o.put("clocks", clocks());
            long[] mem = meminfo();
            o.put("memTotal", mem[0]);
            o.put("memFree", mem[1]);
            o.put("swapTotal", mem[2]);
            o.put("swapFree", mem[3]);
            o.put("memCached", mem[4]);
            o.put("memBuffers", mem[5]);
            o.put("memRaw", mem[6]);
            long[] z = zram();
            o.put("zramTotal", z[0]);
            o.put("zramOrig", z[1]);
            o.put("zramComp", z[2]);
            o.put("ramPlus", ramPlus());
            long[] disk = disk();
            o.put("diskTotal", disk[0]);
            o.put("diskFree", disk[1]);
            o.put("gpuLoad", gpuLoad());
            o.put("gpuHz", gpuHz());
            o.put("zones", GamingBench.thermalZones());
            o.put("rx", rates[0]);
            o.put("tx", rates[1]);
            o.put("netClosed", netClosed);
            o.put("linkDown", link[0]);
            o.put("linkUp", link[1]);
            o.put("kernel", GamingBench.firstLine("/proc/version"));
            o.put("cpuinfo", cpuinfo());
            for (String k : FACT_KEYS) o.put(k, known.optString(k, ""));
            probeJson = o.toString();
            probeAt = now;
            return probeJson;
        } catch (Exception e) { return "{\"error\":\"probe\"}"; }
    }

    /** Deck.status. Display failure is ignored. Anything else returns {"error":"status"}. */
    public String status() {
        try {
            JSONObject known = facts();
            JSONObject o = new JSONObject();
            String model = Build.MODEL == null ? "" : Build.MODEL;
            String shown = known.optString("shown", "");
            if (shown.length() < 2) shown = model;
            if (shown.length() == 0) shown = "This phone";
            String brand = title(known.optString("brand", ""));
            o.put("model", shown);
            o.put("product", model);
            o.put("brand", brand);
            o.put("rawModel", (brand.length() > 0 ? brand + " " : "") + model);
            o.put("release", Build.VERSION.RELEASE == null ? "" : Build.VERSION.RELEASE);
            String[] abis = Build.SUPPORTED_ABIS;
            o.put("abi", abis != null && abis.length > 0 ? abis[0] : "");
            o.put("chip", known.optString("soc", ""));
            o.put("gpu", known.optString("gpu", ""));
            o.put("platform", known.optString("platform", ""));

            BatteryManager bm = (BatteryManager) ctx.getSystemService("batterymanager");
            int cap = bm == null ? -1 : bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
            o.put("battery", cap);
            Intent bat = ctx.registerReceiver(null, new IntentFilter("android.intent.action.BATTERY_CHANGED"));
            boolean hasTemp = bat != null && bat.hasExtra("temperature");
            int temp = hasTemp ? bat.getIntExtra("temperature", 0) : 0;
            int mv = bat == null ? 0 : bat.getIntExtra("voltage", 0);
            o.put("tempKnown", hasTemp && temp > 0);
            o.put("temp", hasTemp ? temp / 10.0 : 0.0);
            o.put("voltage", mv / 1000.0);
            int st = bat == null ? -1 : bat.getIntExtra("status", -1);
            String state = "Battery";
            if (st == 2) state = "Charging";
            else if (st == 5) state = "Full";
            else if (st == 3) state = "Discharging";
            else if (st == 4) state = "Not charging";
            o.put("state", state);
            int ua = bm == null ? Integer.MIN_VALUE : bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW);
            long ma = ua == Integer.MIN_VALUE ? 0L : Math.round(ua / 1000.0);
            o.put("currentMa", ma);
            int uah = bm == null ? Integer.MIN_VALUE : bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER);
            long mah = (uah == Integer.MIN_VALUE || uah <= 0) ? 0L : Math.round(uah / 1000.0);
            o.put("chargeMah", mah);
            try {
                WindowManager wm = ctx instanceof Activity
                    ? ((Activity) ctx).getWindowManager()
                    : (WindowManager) ctx.getSystemService("window");
                Display d = wm.getDefaultDisplay();
                DisplayMetrics m = new DisplayMetrics();
                d.getRealMetrics(m);
                o.put("width", Math.min(m.widthPixels, m.heightPixels));
                o.put("height", Math.max(m.widthPixels, m.heightPixels));
                o.put("dpi", m.densityDpi);
                o.put("hz", Math.round(d.getRefreshRate()));
            } catch (Exception e) { }
            o.put("termux", termuxInstalled());
            o.put("allowed", ctx.checkSelfPermission("com.termux.permission.RUN_COMMAND") == 0);
            boolean api = false;
            try {
                ctx.getPackageManager().getPackageInfo("com.termux.api", 0);
                api = true;
            } catch (Exception e) { api = false; }
            o.put("api", api);
            String power = "regular";
            try {
                if (Settings.Global.getInt(ctx.getContentResolver(), "low_power", 0) == 1) power = "saver";
            } catch (Exception e) { }
            if (!"saver".equals(power)) {
                try {
                    if (Settings.System.getInt(ctx.getContentResolver(), "high_performance_mode", 0) == 1) power = "fast";
                } catch (Exception e) { }
            }
            o.put("power", power);
            thermal(o);
            return o.toString();
        } catch (Exception e) { return "{\"error\":\"status\"}"; }
    }

    /** Deck.signalBars. Failure is {"kind":"none","level":0}. */
    public String signalBars() {
        JSONObject o = new JSONObject();
        String kind = "none";
        int level = 0;
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService("connectivity");
            Network n = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities caps = (cm != null && n != null) ? cm.getNetworkCapabilities(n) : null;
            if (caps != null) {
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) kind = "wifi";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) kind = "cell";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) kind = "ethernet";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) kind = "vpn";
                else kind = "none";
                if (Build.VERSION.SDK_INT >= 29) {
                    int sig = caps.getSignalStrength();
                    if (sig != Integer.MIN_VALUE) level = bars(sig);
                    else level = 0;
                } else level = 0;
            }
            if ("wifi".equals(kind) && level == 0) {
                try {
                    WifiManager wm = (WifiManager) ctx.getApplicationContext().getSystemService("wifi");
                    if (wm != null && wm.getConnectionInfo() != null) {
                        int rssi = wm.getConnectionInfo().getRssi();
                        if (rssi >= -126 && rssi < 0) level = bars(rssi);
                        else level = 0;
                    } else level = 0;
                } catch (Exception e) { level = 0; }
            }
            if ("cell".equals(kind) && level == 0) {
                level = 0;
                if (Build.VERSION.SDK_INT >= 28) {
                    try {
                        TelephonyManager tm = (TelephonyManager) ctx.getSystemService("phone");
                        if (tm != null) {
                            SignalStrength ss = tm.getSignalStrength();
                            if (ss != null) level = Math.max(0, Math.min(4, ss.getLevel()));
                        }
                    } catch (Exception e) { level = 0; }
                }
            }
            o.put("kind", kind);
            o.put("level", level);
        } catch (Exception e) {
            try {
                o.put("kind", "none");
                o.put("level", 0);
            } catch (Exception e2) { }
        }
        return o.toString();
    }

    /**
     * Deck.networkName. Transport order: wifi (1) or wifi-aware (5), then cell (0), ethernet (3), vpn (4).
     * A cell or a named vpn uses the operator, else "Mobile". Anything else with an operator name is reported as cell.
     */
    public String networkName() {
        try {
            JSONObject o = new JSONObject();
            String kind = "";
            String name = "";
            try {
                ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService("connectivity");
                NetworkCapabilities caps = null;
                if (cm != null) {
                    Network n = cm.getActiveNetwork();
                    if (n != null) caps = cm.getNetworkCapabilities(n);
                }
                if (caps != null) {
                    if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(5)) kind = "wifi";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) kind = "cell";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) kind = "ethernet";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) kind = "vpn";
                }
            } catch (Exception e) { kind = ""; }
            try {
                TelephonyManager tm = (TelephonyManager) ctx.getSystemService("phone");
                if (tm != null) {
                    String op = tm.getNetworkOperatorName();
                    if (op == null || op.trim().length() == 0) op = tm.getSimOperatorName();
                    if (op != null) name = op.trim();
                }
            } catch (Exception e) { }
            if ("wifi".equals(kind)) { o.put("kind", "wifi"); o.put("name", "Wi-Fi"); }
            else if ("cell".equals(kind)) { o.put("kind", "cell"); o.put("name", name.length() > 0 ? name : "Mobile"); }
            else if ("ethernet".equals(kind)) { o.put("kind", "ethernet"); o.put("name", "Ethernet"); }
            else if ("vpn".equals(kind) && name.length() > 0) { o.put("kind", "vpn"); o.put("name", name); }
            else if (name.length() > 0) { o.put("kind", kind.length() > 0 ? kind : "cell"); o.put("name", name); }
            else { o.put("kind", kind); o.put("name", "\u2014"); }
            return o.toString();
        } catch (Exception e) { return "{\"kind\":\"\",\"name\":\"\u2014\"}"; }
    }

    /** Deck.networkPosture. A failure keeps whatever was already put and adds {"error":"posture"}. */
    public String networkPosture() {
        JSONObject o = new JSONObject();
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService("connectivity");
            Network n = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities caps = (cm != null && n != null) ? cm.getNetworkCapabilities(n) : null;
            if (caps != null) {
                o.put("vpn", caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN));
                o.put("wifi", caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI));
                o.put("cell", caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR));
                int down = caps.getLinkDownstreamBandwidthKbps();
                int up = caps.getLinkUpstreamBandwidthKbps();
                if (down > 0) o.put("downKbps", down);
                if (up > 0) o.put("upKbps", up);
            }
            LinkProperties lp = (cm != null && n != null) ? cm.getLinkProperties(n) : null;
            if (lp != null) {
                String iface = lp.getInterfaceName();
                if (iface != null && iface.length() > 0) o.put("iface", iface);
                JSONArray dns = new JSONArray();
                for (InetAddress a : lp.getDnsServers()) {
                    String host = a.getHostAddress();
                    if (host != null && host.length() > 0) dns.put(host);
                }
                o.put("dns", dns);
                JSONArray addrs = new JSONArray();
                for (LinkAddress a : lp.getLinkAddresses()) addrs.put(String.valueOf(a));
                o.put("addrs", addrs);
            }
            JSONArray listeners = new JSONArray();
            tcpListeners("/proc/net/tcp", false, listeners);
            tcpListeners("/proc/net/tcp6", true, listeners);
            o.put("listeners", listeners);
        } catch (Exception e) {
            try { o.put("error", "posture"); } catch (Exception e2) { }
        }
        return o.toString();
    }

    /** Deck.sysRead: Sys.read. Only /proc/meminfo and files under /sys/, else "". */
    public String sysRead(String path) { return SysFiles.read(path); }

    /** b.b plus MainActivity.h. Failure is "{}". */
    public String deviceFacts() {
        try {
            String app = "";
            try {
                String n = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionName;
                if (n != null) app = n;
            } catch (Exception e) { }
            JSONObject o = new JSONObject();
            o.put("model", Build.MODEL);
            o.put("brand", Build.BRAND);
            o.put("device", Build.DEVICE);
            o.put("android", Build.VERSION.RELEASE);
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("fingerprint", Build.FINGERPRINT);
            o.put("app", app);
            o.put("pkg", ctx.getPackageName());
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    /** Deck.installedApps: user apps only (not FLAG_SYSTEM), not this package, at most 400, {pkg, label}. */
    public String installedApps() {
        try {
            JSONArray out = new JSONArray();
            PackageManager pm = ctx.getPackageManager();
            List<ApplicationInfo> apps = pm.getInstalledApplications(0);
            String self = ctx.getPackageName();
            for (ApplicationInfo a : apps) {
                if ((a.flags & ApplicationInfo.FLAG_SYSTEM) != 0) continue;
                if (self.equals(a.packageName)) continue;
                CharSequence label = pm.getApplicationLabel(a);
                JSONObject o = new JSONObject();
                o.put("pkg", a.packageName);
                o.put("label", label == null ? a.packageName : label.toString());
                out.put(o);
                if (out.length() >= 0x190) break;
            }
            return out.toString();
        } catch (Exception e) { return "[]"; }
    }

    /** Deck.batteryTemp: tenths of a degree, -1000 when unknown. Same int BatteryTemp.read returns. */
    public int batteryTemp() { return BatteryTemp.read(ctx); }

    /** MainActivity.j. Cached. The EGL display in the smali is EGL_NO_DISPLAY and eglGetDisplay is never called, so the three GL strings stay empty. */
    JSONObject facts() throws Exception {
        if (facts != null) return facts;
        JSONObject o = new JSONObject();
        o.put("soc", prop("ro.soc.model"));
        o.put("hardware", prop("ro.hardware"));
        o.put("brand", prop("ro.product.brand"));
        o.put("device", prop("ro.product.device"));
        o.put("board", prop("ro.product.board"));
        o.put("maker", prop("ro.product.manufacturer"));
        String renderer = "";
        String glVersion = "";
        String glVendorRaw = "";
        String low = renderer.toLowerCase(Locale.US);
        String vendor;
        if (low.contains("xclipse")) vendor = "AMD";
        else if (low.contains("adreno")) vendor = "Qualcomm";
        else if (low.contains("mali") || low.contains("immortalis")) vendor = "ARM";
        else if (low.contains("powervr")) vendor = "Imagination";
        else if (low.contains("maleoon")) vendor = "Huawei";
        else if (low.contains("nvidia") || low.contains("tegra")) vendor = "NVIDIA";
        else if (glVendorRaw == null || blankName(glVendorRaw)) vendor = "";
        else vendor = glVendorRaw.trim();
        String vulkan = "";
        if (renderer.length() > 0) {
            Matcher m = Pattern.compile("(?i)(xclipse\\s*\\d+|adreno\\s*(?:\\d+[a-z]*)|mali-?[a-z0-9]+|immortalis-?[a-z0-9]+|powervr\\s*[a-z0-9]+)").matcher(renderer);
            if (m.find()) vulkan = title(m.group(1).replaceAll("\\s+", " ").trim());
        }
        if (vulkan.length() == 0 && !blankName(renderer)) vulkan = renderer;
        String egl = "";
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService("activity");
            if (am != null) {
                ConfigurationInfo ci = am.getDeviceConfigurationInfo();
                if (ci != null && ci.getGlEsVersion() != null) egl = ci.getGlEsVersion().trim();
            }
        } catch (Throwable t) { egl = ""; }
        o.put("renderer", renderer);
        o.put("glVersion", glVersion);
        o.put("glVendor", vendor);
        o.put("egl", egl);
        o.put("vulkan", vulkan);
        String gpu = vulkan.length() > 0 ? vulkan : renderer;
        o.put("gpu", gpu);
        String shown = "";
        String[] markets = {
            "ro.product.marketname", "ro.product.vendor.marketname", "ro.product.odm.marketname",
            "ro.product.system.marketname", "ro.product.product.marketname"
        };
        boolean foundName = false;
        for (String key : markets) {
            String v = prop(key);
            if (v.length() > 1 && !v.equals(Build.MODEL)) { shown = v; foundName = true; break; }
        }
        if (!foundName) {
            try {
                String v = Settings.Global.getString(ctx.getContentResolver(), "device_name");
                if (v != null) {
                    v = v.trim();
                    if (v.length() > 1 && !v.equals(Build.MODEL)) { shown = v; foundName = true; }
                }
            } catch (Exception e) { }
        }
        if (!foundName) shown = Build.MODEL == null ? "" : Build.MODEL;
        o.put("shown", shown);
        o.put("platform", prop("ro.board.platform"));
        o.put("abi", prop("ro.product.cpu.abi"));
        o.put("sdk", prop("ro.build.version.sdk"));
        o.put("patch", prop("ro.build.version.security_patch"));
        o.put("buildId", prop("ro.build.display.id"));
        o.put("built", prop("ro.build.date"));
        String one = prop("ro.build.version.oneui");
        long oneN = GamingBench.leadingLong(one);
        if (oneN >= 10000L) {
            long major = oneN / 10000L;
            long minor = (oneN / 100L) % 100L;
            one = major + "." + minor;
        }
        o.put("oneui", one);
        o.put("fingerprint", prop("ro.build.fingerprint"));
        o.put("brand", title(o.optString("brand", "")));
        o.put("maker", title(o.optString("maker", "")));
        o.put("ramType", ramType());
        o.put("ufs", ufs());
        facts = o;
        return o;
    }

    /** MainActivity.l. Failure leaves the object unchanged. */
    void thermal(JSONObject o) {
        try {
            PowerManager pm = (PowerManager) ctx.getSystemService("power");
            int status = -1;
            if (pm != null && Build.VERSION.SDK_INT >= 29) status = pm.getCurrentThermalStatus();
            o.put("thermalStatus", status);
            long now = SystemClock.uptimeMillis();
            if (pm != null && Build.VERSION.SDK_INT >= 30 && now - headAt > 0x7d0L) {
                float h = pm.getThermalHeadroom(10);
                headAt = now;
                if (Float.isNaN(h)) h = -1f;
                headroom = h;
            }
            o.put("headroom", (double) headroom);
        } catch (Exception e) { }
    }

    /** MainActivity.a. Stops at the first missing cpuN directory after cpu0. Also stores the live count for the next probe. */
    JSONArray coresLive() {
        JSONArray out = new JSONArray();
        cores = 0;
        try {
            for (int i = 0; i < 16; i++) {
                File freq = new File("/sys/devices/system/cpu/cpu" + i + "/cpufreq/scaling_cur_freq");
                if (!freq.isFile()) {
                    if (i > 0 && !new File("/sys/devices/system/cpu/cpu" + i).isDirectory()) break;
                    continue;
                }
                cores++;
                long khz = GamingBench.leadingLong(GamingBench.firstLine(freq.getPath()));
                long mhz = 0;
                if (khz > 0) mhz = Math.round(khz / 1000.0);
                JSONObject one = new JSONObject();
                one.put("id", i);
                one.put("mhz", mhz);
                out.put(one);
            }
        } catch (Exception e) { }
        return out;
    }

    /** The clocks array in Deck.probe: one object, governor of cpu0, mhz hardcoded 0. */
    JSONArray clocks() {
        JSONArray out = new JSONArray();
        try {
            String gov = GamingBench.firstLine("/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor");
            JSONObject one = new JSONObject();
            one.put("gov", gov);
            one.put("mhz", 0);
            out.put(one);
        } catch (Exception e) { }
        return out;
    }

    /** MainActivity.c. /proc/stat busy percent when it has moved, else the average of (cur-min)/(max-min). */
    int cpuPct() {
        int fromStat = 0;
        BufferedReader r = null;
        try {
            r = new BufferedReader(new FileReader("/proc/stat"));
            long total = 0, idle = 0;
            String line;
            while ((line = r.readLine()) != null) {
                if (!line.startsWith("cpu")) break;
                if (line.startsWith("cpu ")) continue;
                String[] p = line.trim().split("\\s+");
                if (p.length < 5) continue;
                long idlePart = GamingBench.leadingLong(p[4]);
                if (p.length > 5) idlePart += GamingBench.leadingLong(p[5]);
                long sum = 0;
                for (int i = 1; i < p.length && i <= 8; i++) sum += GamingBench.leadingLong(p[i]);
                idle += idlePart;
                total += sum;
            }
            if (cpuTotal >= 0 && total > cpuTotal) {
                long dTotal = total - cpuTotal;
                long dIdle = idle - cpuIdle;
                if (dTotal > 0) {
                    fromStat = (int) Math.round((dTotal - dIdle) * 100.0 / dTotal);
                    if (fromStat < 0) fromStat = 0;
                    if (fromStat > 100) fromStat = 100;
                }
            }
            cpuTotal = total;
            cpuIdle = idle;
        } catch (Exception e) {
            fromStat = 0;
        } finally { try { if (r != null) r.close(); } catch (Exception e) { } }
        int fromFreq = -1;
        File[] cpus = new File("/sys/devices/system/cpu").listFiles();
        if (cpus != null) {
            int sum = 0, n = 0;
            for (File cpu : cpus) {
                if (!cpu.getName().matches("cpu\\d+")) continue;
                long cur = GamingBench.leadingLong(GamingBench.firstLine(new File(cpu, "cpufreq/scaling_cur_freq").getPath()));
                long max = GamingBench.leadingLong(GamingBench.firstLine(new File(cpu, "cpufreq/cpuinfo_max_freq").getPath()));
                long min = GamingBench.leadingLong(GamingBench.firstLine(new File(cpu, "cpufreq/cpuinfo_min_freq").getPath()));
                if (max <= min || cur <= 0) continue;
                int p = (int) Math.round((cur - min) * 100.0 / (double) (max - min));
                if (p < 0) p = 0;
                if (p > 100) p = 100;
                sum += p;
                n++;
            }
            if (n > 0) fromFreq = (int) Math.round(sum / (double) n);
        }
        if (fromStat > 0) return fromStat;
        if (fromFreq >= 0) return fromFreq;
        return 0;
    }

    /** MainActivity.f. kB turned into bytes. Index 1 is MemAvailable, published as memFree. Index 6 is MemFree, published as memRaw. */
    long[] meminfo() {
        long[] v = new long[7];
        BufferedReader r = null;
        try {
            r = new BufferedReader(new FileReader("/proc/meminfo"));
            String line;
            while ((line = r.readLine()) != null) {
                String[] p = line.trim().split("\\s+");
                long n = p.length > 1 ? GamingBench.leadingLong(p[1]) : 0;
                if (line.startsWith("MemTotal:")) v[0] = n;
                else if (line.startsWith("MemAvailable:")) v[1] = n;
                else if (line.startsWith("SwapTotal:")) v[2] = n;
                else if (line.startsWith("SwapFree:")) v[3] = n;
                else if (line.startsWith("Cached:")) v[4] = n;
                else if (line.startsWith("Buffers:")) v[5] = n;
                else if (line.startsWith("MemFree:")) v[6] = n;
            }
        } catch (Exception e) {
        } finally { try { if (r != null) r.close(); } catch (Exception e) { } }
        for (int i = 0; i < v.length; i++) v[i] *= 1024L;
        return v;
    }

    /** MainActivity.m. The zram device with the largest disksize, and its mm_stat orig and comp. */
    long[] zram() {
        long best = 0, orig = 0, comp = 0;
        for (int i = 0; i < 8; i++) {
            String base = "/sys/block/zram" + i;
            long size = GamingBench.leadingLong(GamingBench.firstLine(base + "/disksize"));
            if (size <= 0) continue;
            String stat = GamingBench.firstLine(base + "/mm_stat");
            long o = 0, c = 0;
            if (stat.length() > 0) {
                String[] p = stat.trim().split("\\s+");
                if (p.length > 0) o = GamingBench.leadingLong(p[0]);
                if (p.length > 1) c = GamingBench.leadingLong(p[1]);
            }
            if (size > best) { best = size; orig = o; comp = c; }
        }
        return new long[] { best, orig, comp };
    }

    /** The ramPlus block in Deck.probe. 2/4/6/8/12 are GiB. 2048/4096/6144/8192/12288 are MiB. */
    long ramPlus() {
        try {
            String[] keys = { "ram_expand_size", "zram_size" };
            for (String k : keys) {
                String s = Settings.Global.getString(ctx.getContentResolver(), k);
                if (s == null || s.trim().length() == 0) s = Settings.Secure.getString(ctx.getContentResolver(), k);
                if (s == null) continue;
                long n = GamingBench.leadingLong(s.trim());
                if (n == 2 || n == 4 || n == 6 || n == 8 || n == 12) return 0x40000000L * n;
                if (n == 0x800L || n == 0x1000L || n == 0x1800L || n == 0x2000L || n == 0x3000L) return 0x100000L * n;
            }
        } catch (Exception e) { }
        return 0;
    }

    long[] disk() {
        try {
            StatFs st = new StatFs(Environment.getDataDirectory().getAbsolutePath());
            long total = st.getBlockSizeLong() * st.getBlockCountLong();
            long free = st.getBlockSizeLong() * st.getAvailableBlocksLong();
            return new long[] { total, free };
        } catch (Exception e) { return new long[] { 0, 0 }; }
    }

    /** Link bandwidth in bytes per second. kbps * 1000 / 8. */
    long[] linkBytes() {
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService("connectivity");
            NetworkCapabilities caps = null;
            if (cm != null) {
                Network n = cm.getActiveNetwork();
                if (n != null) caps = cm.getNetworkCapabilities(n);
            }
            if (caps == null) return new long[] { 0, 0 };
            int down = caps.getLinkDownstreamBandwidthKbps();
            int up = caps.getLinkUpstreamBandwidthKbps();
            long d = down > 0 ? down * 1000L / 8L : 0;
            long u = up > 0 ? up * 1000L / 8L : 0;
            return new long[] { d, u };
        } catch (Exception e) { return new long[] { 0, 0 }; }
    }

    /** MainActivity.b. The first Hardware, model name, or Processor line, after the colon. */
    String cpuinfo() {
        BufferedReader r = null;
        try {
            r = new BufferedReader(new FileReader("/proc/cpuinfo"));
            String line;
            while ((line = r.readLine()) != null) {
                if (!line.startsWith("Hardware") && !line.startsWith("model name") && !line.startsWith("Processor")) continue;
                int c = line.indexOf(':');
                if (c <= 0) continue;
                return line.substring(c + 1).trim();
            }
        } catch (Exception e) {
        } finally { try { if (r != null) r.close(); } catch (Exception e) { } }
        return "";
    }

    /** MainActivity.d. MHz. A remembered path is reused until it reads 0. */
    int gpuHz() {
        if (gpuHzPath.length() > 0) {
            int hz = scaleHz(GamingBench.leadingLong(GamingBench.firstLine(gpuHzPath)));
            if (hz > 0) return hz;
            gpuHzPath = "";
        }
        String[] known = {
            "/sys/kernel/gpu/gpu_clock",
            "/sys/kernel/gpu/gpu_freq",
            "/sys/devices/platform/exynos-gpu/gpu_clock",
            "/sys/devices/platform/exynos-gpu/gpu_freq",
            "/sys/class/kgsl/kgsl-3d0/gpuclk",
            "/sys/class/kgsl/kgsl-3d0/devfreq/cur_freq",
            "/sys/class/misc/mali0/device/clock",
            "/sys/class/misc/mali0/device/cur_freq"
        };
        for (String path : known) {
            int hz = scaleHz(GamingBench.leadingLong(GamingBench.firstLine(path)));
            if (hz > 0) { gpuHzPath = path; return hz; }
        }
        File[] devs = new File("/sys/class/devfreq").listFiles();
        if (devs != null) {
            for (File d : devs) {
                if (!gpuName(d.getName())) continue;
                String path = new File(d, "cur_freq").getPath();
                int hz = scaleHz(GamingBench.leadingLong(GamingBench.firstLine(path)));
                if (hz > 0) { gpuHzPath = path; return hz; }
            }
        }
        File[] plats = new File("/sys/devices/platform").listFiles();
        if (plats != null) {
            for (File d : plats) {
                if (!gpuName(d.getName())) continue;
                String[] rel = { "gpu_clock", "gpu_freq", "cur_freq", "devfreq/" + d.getName() + "/cur_freq" };
                for (String n : rel) {
                    String path = new File(d, n).getPath();
                    int hz = scaleHz(GamingBench.leadingLong(GamingBench.firstLine(path)));
                    if (hz > 0) { gpuHzPath = path; return hz; }
                }
            }
        }
        return 0;
    }

    /** MainActivity.e. Percent, or -1. A remembered path is reused until it reads below 0. */
    int gpuLoad() {
        if (gpuLoadPath.length() > 0) {
            int n = loadPct(gpuLoadPath);
            if (n >= 0) return n;
            gpuLoadPath = "";
        }
        String[] known = {
            "/sys/kernel/gpu/gpu_busy",
            "/sys/kernel/gpu/gpu_utilization",
            "/sys/devices/platform/exynos-gpu/gpu_busy",
            "/sys/devices/platform/exynos-gpu/utilization",
            "/sys/class/kgsl/kgsl-3d0/gpu_busy_percentage",
            "/sys/class/kgsl/kgsl-3d0/devfreq/gpu_load",
            "/sys/class/misc/mali0/device/utilization"
        };
        for (String path : known) {
            int n = loadPct(path);
            if (n >= 0) { gpuLoadPath = path; return n; }
        }
        File[] devs = new File("/sys/class/devfreq").listFiles();
        if (devs != null) {
            for (File d : devs) {
                if (!gpuName(d.getName())) continue;
                String path = new File(d, "load").getPath();
                String text = GamingBench.firstLine(path);
                if (text.length() == 0) continue;
                String[] p = text.trim().split("\\s+");
                int n;
                if (p.length >= 2) {
                    long a = GamingBench.leadingLong(p[0]);
                    long b = GamingBench.leadingLong(p[1]);
                    if (b > 0) n = (int) Math.min(100L, Math.round(a * 100.0 / b));
                    else n = -1;
                } else n = loadPct(path);
                if (n >= 0) { gpuLoadPath = path; return n; }
            }
        }
        return -1;
    }

    /** MainActivity.K. */
    static int loadPct(String path) {
        String s = GamingBench.firstLine(path).toLowerCase(Locale.US);
        if (s.length() == 0) return -1;
        if (s.contains("idle")) return 0;
        s = s.replace("%", " ").trim();
        String[] p = s.split("\\s+");
        long n = GamingBench.leadingLong(p[0]);
        if (n < 0) return -1;
        if (n <= 100) return (int) n;
        if (n <= 1000) return (int) Math.min(100L, Math.round(n / 10.0));
        return -1;
    }

    /** MainActivity.S. */
    static int scaleHz(long n) {
        if (n <= 0) return 0;
        if (n > 0xf4240L) return (int) Math.round(n / 1000000.0);
        if (n > 0x2710L) return (int) Math.round(n / 1000.0);
        return (int) n;
    }

    /** MainActivity.v. */
    static boolean gpuName(String n) {
        n = n.toLowerCase(Locale.US);
        return n.contains("gpu") || n.contains("mali") || n.contains("g3d") || n.contains("kgsl")
            || n.contains("sgpu") || n.contains("xclipse") || n.contains("amdgpu");
    }

    /** MainActivity.g. Smoothed bytes per second. netClosed is set when every counter is missing. */
    double[] netRates() {
        long[] sample = counters(-1);
        long now = System.currentTimeMillis();
        if (sample == null) {
            netClosed = true;
            rxRate = 0;
            txRate = 0;
            rxBase = -1;
            zeroStreak = 0;
            return new double[] { 0, 0 };
        }
        netClosed = false;
        if (rxBase >= 0 && now > netAt) {
            double dt = (now - netAt) / 1000.0;
            if (dt < 0.04) return new double[] { rxRate, txRate };
            long rx = sample[0], tx = sample[1];
            if (rx >= rxBase && tx >= txBase) {
                if (dt < 8.0) {
                    double rxB = (rx - rxBase) / dt;
                    double txB = (tx - txBase) / dt;
                    if (rxB == 0 && txB == 0) zeroStreak++;
                    else zeroStreak = 0;
                    if (rxB >= 0 && txB >= 0 && rxB < 5.0e8 && txB < 5.0e8) {
                        rxRate = rxRate * 0.35 + rxB * 0.65;
                        txRate = txRate * 0.35 + txB * 0.65;
                    }
                    if (zeroStreak >= 5) {
                        zeroStreak = 0;
                        int kept = netSource;
                        long[] alt = counters(kept);
                        if (alt == null) {
                            netSource = kept;
                        } else {
                            rxBase = alt[0];
                            txBase = alt[1];
                            netAt = now;
                            rxRate = 0;
                            txRate = 0;
                            return new double[] { 0, 0 };
                        }
                    }
                }
            } else {
                rxRate = 0;
                txRate = 0;
                zeroStreak = 0;
            }
        }
        rxBase = sample[0];
        txBase = sample[1];
        netAt = now;
        return new double[] { rxRate, txRate };
    }

    /**
     * MainActivity.t. Sources, in order: TrafficStats, the active iface, the sum of /sys/class/net, /proc/net/dev.
     * skip < 0 reuses the source that worked last time. The smali starts a fresh search at index 1 when /proc/net/dev had a row.
     */
    long[] counters(int skip) {
        long[] traffic = null;
        long trx = TrafficStats.getTotalRxBytes();
        long ttx = TrafficStats.getTotalTxBytes();
        if (trx >= 0 && ttx >= 0 && (trx != 0 || ttx != 0)) traffic = new long[] { trx, ttx };

        long[] iface = null;
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService("connectivity");
            Network n = cm == null ? null : cm.getActiveNetwork();
            LinkProperties lp = (cm != null && n != null) ? cm.getLinkProperties(n) : null;
            if (lp != null) {
                String name = lp.getInterfaceName();
                if (name != null && name.length() > 0 && name.indexOf('/') < 0 && name.indexOf('.') < 0) {
                    long ir = GamingBench.leadingLong(GamingBench.firstLine("/sys/class/net/" + name + "/statistics/rx_bytes"));
                    long it = GamingBench.leadingLong(GamingBench.firstLine("/sys/class/net/" + name + "/statistics/tx_bytes"));
                    if (ir > 0 || it > 0) iface = new long[] { ir, it };
                }
            }
        } catch (Exception e) { iface = null; }

        long[] sum = null;
        File[] nets = new File("/sys/class/net").listFiles();
        if (nets != null) {
            long sr = 0, st = 0;
            boolean any = false;
            for (File f : nets) {
                String name = f.getName();
                if (name.equals("lo") || name.startsWith("dummy") || name.startsWith("ifb")) continue;
                long ir = GamingBench.leadingLong(GamingBench.firstLine(new File(f, "statistics/rx_bytes").getPath()));
                long it = GamingBench.leadingLong(GamingBench.firstLine(new File(f, "statistics/tx_bytes").getPath()));
                if (ir == 0 && it == 0) continue;
                sr += ir;
                st += it;
                any = true;
            }
            if (any) sum = new long[] { sr, st };
        }

        long[] dev = null;
        boolean found = false;
        long dr = 0, dt = 0;
        BufferedReader br = null;
        try {
            br = new BufferedReader(new FileReader("/proc/net/dev"));
            String line;
            while ((line = br.readLine()) != null) {
                int c = line.indexOf(':');
                if (c < 0) continue;
                String name = line.substring(0, c).trim();
                if (name.equals("lo") || name.startsWith("dummy") || name.startsWith("ifb")) continue;
                String rest = line.substring(c + 1).trim();
                String[] p = rest.split("\\s+");
                if (p.length < 9) continue;
                long ir = GamingBench.leadingLong(p[0]);
                long it = GamingBench.leadingLong(p[8]);
                if (ir == 0 && it == 0) continue;
                dr += ir;
                dt += it;
                found = true;
            }
        } catch (Exception e) {
        } finally { try { if (br != null) br.close(); } catch (Exception e) { } }
        if (found) dev = new long[] { dr, dt };

        long[][] src = { traffic, iface, sum, dev };
        if (skip < 0 && netSource >= 0 && netSource < 4 && src[netSource] != null) return src[netSource];
        int prev = netSource;
        for (int i = found ? 1 : 0; i < 4; i++) {
            if (i == skip) continue;
            if (src[i] == null) continue;
            if (prev != i) { rxBase = -1; rxRate = 0; txRate = 0; }
            netSource = i;
            return src[i];
        }
        if (skip >= 0 && skip < 4 && src[skip] != null) {
            netSource = skip;
            return src[skip];
        }
        netSource = -1;
        return null;
    }

    /** MainActivity.J. Listening sockets, at most 24 across both files. One bad line ends that file. */
    static void tcpListeners(String path, boolean v6, JSONArray out) {
        if (out.length() >= 24) return;
        BufferedReader r = null;
        try {
            r = new BufferedReader(new FileReader(path));
            boolean header = true;
            String line;
            while ((line = r.readLine()) != null) {
                if (out.length() >= 24) break;
                if (header) { header = false; continue; }
                String[] p = line.trim().split("\\s+");
                if (p.length < 4) continue;
                if (!"0A".equalsIgnoreCase(p[3])) continue;
                int colon = p[1].indexOf(':');
                if (colon <= 0) continue;
                String ip = v6 ? "" : hexIp(p[1].substring(0, colon));
                if (!v6 && ip.length() == 0) continue;
                int port = Integer.parseInt(p[1].substring(colon + 1), 16);
                if (port <= 0 || port > 0xffff) continue;
                out.put(v6 ? "tcp6:" + port : ip + ":" + port);
            }
        } catch (Exception e) {
        } finally { try { if (r != null) r.close(); } catch (Exception e) { } }
    }

    /** MainActivity.s. Eight little-endian hex digits, or "". */
    static String hexIp(String h) {
        if (h == null || h.length() != 8) return "";
        try {
            long v = Long.parseLong(h, 16);
            return (v & 0xff) + "." + ((v >> 8) & 0xff) + "." + ((v >> 16) & 0xff) + "." + ((v >> 24) & 0xff);
        } catch (Exception e) { return ""; }
    }

    /** 0..4 stays a bar count. Anything else is a dBm: -55/-67/-80/-90. */
    static int bars(int sig) {
        if (sig >= 0 && sig <= 4) return sig;
        if (sig >= -55) return 4;
        if (sig >= -67) return 3;
        if (sig >= -80) return 2;
        if (sig >= -90) return 1;
        return 0;
    }

    /** MainActivity.P. */
    boolean termuxInstalled() {
        try {
            ctx.getPackageManager().getPackageInfo("com.termux", 0);
            return true;
        } catch (Exception e) { return false; }
    }

    String ramType() {
        String[] files = {
            "/sys/class/sec/sec_hw_param/ddr_type",
            "/sys/devices/virtual/sec/sec_hw_param/ddr_type",
            "/sys/class/sec/sec_hw_param/lpddr_type",
            "/sys/devices/platform/ddr_type"
        };
        for (String f : files) {
            String s = ddr(GamingBench.firstLine(f));
            if (s.length() > 0) return s;
        }
        String[] keys = { "ro.boot.ddr_type", "ro.boot.hardware.ddr", "ro.vendor.ddr_type" };
        for (String k : keys) {
            String s = ddr(prop(k));
            if (s.length() > 0) return s;
        }
        String hay = chipHay();
        if (has(hay, "s5e9965", "exynos2600", "exynos 2600", "sm-s942", "m1s", "s5e9955", "exynos2500", "exynos 2500",
                "sm-s938", "sm-s931", "s5e9945", "exynos2400", "exynos 2400", "sm-s921", "sm-s926", "sm-s928",
                "sm8650", "sm8750", "sm8735", "sm8635", "mt6989", "mt6991", "dimensity 9300", "dimensity 9400",
                "tensor g4", "tensor g5", "zuma", "sm8550", "sm8475", "sm8450", "s5e9925", "exynos2200", "exynos 2200", "tensor g3"))
            return "LPDDR5X";
        if (has(hay, "sm7325", "sm6375", "sm6225", "mt6769", "mt6765", "helio g85", "helio g80", "helio g99"))
            return "LPDDR4X";
        return "";
    }

    /** MainActivity.x. */
    static String ddr(String s) {
        if (s == null) return "";
        s = s.trim().toLowerCase(Locale.US).replace("_", "").replace(" ", "").replace("-", "");
        if (s.length() == 0) return "";
        if (s.contains("lpddr5x")) return "LPDDR5X";
        if (s.contains("lpddr5")) return "LPDDR5";
        if (s.contains("lpddr4x")) return "LPDDR4X";
        if (s.contains("lpddr4")) return "LPDDR4";
        if (s.contains("lpddr3")) return "LPDDR3";
        return "";
    }

    String ufs() {
        String[] files = {
            "/sys/block/sda/device/spec_version",
            "/sys/block/sda/device/rev",
            "/sys/class/scsi_host/host0/ufs_version",
            "/sys/devices/platform/soc/1d84000.ufshc/ufs_version",
            "/sys/devices/platform/112b0000.ufshc/ufs_version",
            "/sys/devices/platform/soc/1d84000.ufshc/device_descriptor/specification_version"
        };
        for (String f : files) {
            String s = ufsLabel(GamingBench.firstLine(f));
            if (s.length() > 0) return s;
        }
        File[] plats = new File("/sys/devices/platform").listFiles();
        if (plats != null) {
            int seen = 0;
            for (File d : plats) {
                if (seen >= 0x30) break;
                seen++;
                String s = ufsOf(d);
                if (s.length() > 0) return s;
                File[] kids = d.listFiles();
                if (kids == null) continue;
                int n = 0;
                for (File k : kids) {
                    if (n >= 0x18) break;
                    n++;
                    s = ufsOf(k);
                    if (s.length() > 0) return s;
                }
            }
        }
        String hay = chipHay();
        if (has(hay, "s5e9965", "exynos2600", "exynos 2600", "sm-s942", "m1s", "sm8750", "sm8735")) return "UFS 4.1 class";
        if (has(hay, "s5e9955", "exynos2500", "exynos 2500", "s5e9945", "exynos2400", "exynos 2400", "sm8650", "sm8550"))
            return "UFS 4.0 class";
        if (has(hay, "sm8450", "sm7325", "exynos2200", "exynos 2200")) return "UFS 3.1 class";
        return "";
    }

    /** MainActivity.T. */
    static String ufsOf(File dir) {
        if (dir == null) return "";
        if (!dir.getName().toLowerCase(Locale.US).contains("ufs")) return "";
        String s = ufsLabel(GamingBench.firstLine(new File(dir, "ufs_version").getPath()));
        if (s.length() > 0) return s;
        return ufsLabel(GamingBench.firstLine(new File(dir, "device_descriptor/specification_version").getPath()));
    }

    /** MainActivity.B. */
    static String ufsLabel(String s) {
        if (s == null) return "";
        s = s.trim().toLowerCase(Locale.US).replace("ufs", "").trim();
        if (s.length() == 0 || s.equals("0")) return "";
        if (s.startsWith("4.2") || s.equals("420") || s.equals("0420")) return "UFS 4.2";
        if (s.startsWith("4.1") || s.equals("410") || s.equals("0410")) return "UFS 4.1";
        if (s.startsWith("4.0") || s.equals("400") || s.equals("0400")) return "UFS 4.0";
        if (s.startsWith("3.1") || s.equals("310") || s.equals("0310")) return "UFS 3.1";
        if (s.startsWith("3.0") || s.equals("300")) return "UFS 3.0";
        if (s.startsWith("2.2") || s.equals("220")) return "UFS 2.2";
        if (s.startsWith("2.1") || s.equals("210")) return "UFS 2.1";
        if (s.startsWith("2.0") || s.equals("200")) return "UFS 2.0";
        return "";
    }

    /** MainActivity.O, then MainActivity.q. */
    String chipHay() {
        String model = Build.MODEL == null ? "" : Build.MODEL;
        String device = Build.DEVICE == null ? "" : Build.DEVICE;
        String hay = prop("ro.soc.model") + " " + prop("ro.hardware") + " " + prop("ro.product.board") + " "
            + prop("ro.board.platform") + " " + model + " " + device + " " + prop("ro.product.device");
        return hay.toLowerCase(Locale.US);
    }

    static boolean has(String hay, String... needles) {
        for (String n : needles) if (hay.contains(n)) return true;
        return false;
    }

    /** MainActivity.D. */
    static String title(String s) {
        if (s == null) return "";
        s = s.trim().replaceAll("\\s+", " ");
        if (s.length() == 0) return "";
        for (int i = 0; i < s.length(); i++) if (Character.isUpperCase(s.charAt(i))) return s;
        StringBuilder b = new StringBuilder(s.length());
        boolean cap = true;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == ' ' || c == '-' || c == '/' || c == '_') { b.append(c); cap = true; }
            else {
                if (cap && Character.isLetter(c)) b.append(Character.toUpperCase(c));
                else b.append(c);
                cap = false;
            }
        }
        return b.toString();
    }

    /** MainActivity.z. Empty, or a Samsung vendor string with the dots and commas taken out. */
    static boolean blankName(String s) {
        if (s == null) return true;
        s = s.toLowerCase(Locale.US).replace(".", "").replace(",", "").replace("  ", " ").trim();
        if (s.length() == 0) return true;
        return s.equals("samsung") || s.equals("samsung electronics")
            || s.equals("samsung electronics co ltd") || s.equals("samsung electronics co ltd.");
    }

    /** MainActivity.E. SystemProperties.get, then getprop. A reflection failure is not tried again. */
    static String prop(String key) {
        String out = "";
        try {
            if (!propTried) {
                propTried = true;
                Class<?> c = Class.forName("android.os.SystemProperties");
                propGet = c.getMethod("get", String.class, String.class);
            }
            if (propGet != null) {
                Object v = propGet.invoke(null, key, "");
                if (v != null) out = String.valueOf(v).trim();
                return out;
            }
        } catch (Throwable t) { propGet = null; }
        try {
            Process p = new ProcessBuilder("getprop", key).redirectErrorStream(true).start();
            BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream()));
            String line = r.readLine();
            r.close();
            p.waitFor();
            if (line != null) out = line.trim();
        } catch (Exception e) { }
        return out;
    }
}
