package meridian.hardware.platform;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import org.junit.Test;

import meridian.kernel.json.Json;

/**
 * The profile from an app-level read alone and from the app's read with the shell's. The two reads in src/test/resources
 * are constructed, not recorded on a phone: each section is in the format Android prints (getprop, /proc/cpuinfo, cpufreq,
 * SurfaceFlinger's GLES line, service list, cmd gpu vkjson); the phone check is the PLATFORM screen on the phone itself.
 */
public final class PlatformTest {
    static String res(String n) throws Exception { return new String(PlatformTest.class.getResourceAsStream("/" + n).readAllBytes(), StandardCharsets.UTF_8); }

    @SuppressWarnings("unchecked")
    static Map<String, Object> row(Map<String, Object> p, String sec, String k) {
        for (Object s : (List<Object>) p.get("sections")) {
            Map<String, Object> m = (Map<String, Object>) s;
            if (!sec.equals(m.get("id"))) continue;
            for (Object r : (List<Object>) m.get("rows")) if (k.equals(((Map<String, Object>) r).get("k"))) return (Map<String, Object>) r;
        }
        fail("no row " + sec + "/" + k); return null;
    }
    static String v(Map<String, Object> p, String sec, String k) { return String.valueOf(row(p, sec, k).get("v")); }

    @SuppressWarnings("unchecked")
    @Test public void theAppAloneSaysWhatOnlyTheShellCanRead() throws Exception {
        Map<String, Object> p = Platform.build(res("app-read.txt"), 1000L, "k");
        assertEquals("app", p.get("level"));
        assertEquals("SM-S942B", v(p, "identity", "Model"));
        assertEquals("app", row(p, "identity", "Model").get("src"));
        Map<String, Object> gpu = row(p, "gpu", "GPU");
        assertEquals("", gpu.get("v")); assertEquals("none", gpu.get("src")); assertEquals("shell", gpu.get("need"));
        assertEquals("3.2", v(p, "apis", "OpenGL ES"));
        assertEquals("1.3 · level 1", v(p, "apis", "Vulkan (declared)"));
        assertEquals("H.264 HEVC AV1", v(p, "apis", "Hardware video decode"));
        assertEquals("H.264", v(p, "apis", "Hardware video encode"));
        Map<String, Object> caps = (Map<String, Object>) p.get("caps");
        assertEquals(10, ((Number) caps.get("cores")).intValue());
        assertEquals("1.3", caps.get("vulkan"));
        assertEquals("s5e9965", caps.get("soc"));
        assertEquals(11264L, ((Number) caps.get("ramMb")).longValue());
        assertEquals(false, ((Map<String, Object>) caps.get("npu")).get("read"));
    }

    @SuppressWarnings("unchecked")
    @Test public void theCpuIsItsClustersAndTheFeaturesTheEngineUses() throws Exception {
        Map<String, Object> p = Platform.build(res("app-read.txt"), 1000L, "k");
        assertEquals("6 × Arm part 0xd8e · 400–2750 MHz · capacity 512 · cpus 0 1 2 3 4 5", v(p, "cpu", "Cluster 1"));
        assertEquals("1 × Cortex-X925 · 700–3800 MHz · capacity 1024 · cpus 9", v(p, "cpu", "Cluster 3"));
        assertEquals("schedutil", v(p, "cpu", "Governor"));
        assertEquals("asimddp i8mm bf16 sve2 sme sme2 fphp asimdhp", v(p, "cpu", "AI features"));
        assertEquals("int8 matrix (i8mm) · SME2 · bf16", v(p, "engine", "CPU kernels"));
        assertTrue(String.valueOf(p.get("features")).contains("i8mm"));
    }

    @SuppressWarnings("unchecked")
    @Test public void theShellFillsTheRestAndKeepsNoIdentifierOfThisPhone() throws Exception {
        Map<String, Object> p = Platform.build(res("app-read.txt") + res("shell-read.txt"), 2000L, "k");
        assertEquals("shell", p.get("level"));
        assertEquals("Galaxy S26", v(p, "identity", "Marketing name"));
        assertEquals("One UI 8.5", v(p, "oem", "OEM software"));
        assertEquals("Enforcing", v(p, "android", "SELinux"));
        assertEquals("locked", v(p, "android", "Bootloader lock"));
        assertEquals("6.6.50-android15-8-31998796-abS942BXXU1AYA1", v(p, "android", "Kernel"));
        assertEquals("Samsung Xclipse 960", v(p, "gpu", "GPU"));
        assertEquals("Samsung", v(p, "gpu", "Vendor"));
        assertEquals("64", v(p, "gpu", "Subgroup size"));
        assertEquals("64 KB", v(p, "gpu", "Shared memory (compute)"));
        assertEquals("1.3.306", v(p, "drivers", "Vulkan API"));
        assertEquals("Driver 2.0.3", v(p, "drivers", "Vulkan driver info"));
        assertEquals("Samsung Electronics Co., Ltd., Samsung Xclipse 960, OpenGL ES 3.2 ANGLE git hash: 0123456789ab", v(p, "drivers", "OpenGL ES driver"));
        assertEquals("UFS 4.1", v(p, "storage", "Type"));
        assertEquals("SAMSUNG KLUFG8RHGB-B0E1 (rev 0400)", v(p, "storage", "Device"));
        assertEquals("f2fs", v(p, "storage", "/data file system"));
        assertEquals("8192 MB · lz4", v(p, "memory", "zram"));
        assertEquals("library present", v(p, "apis", "OpenCL"));
        assertEquals("yes", v(p, "engine", "Vulkan fp16"));
        assertEquals("yes", v(p, "engine", "Vulkan integer dot"));
        assertEquals("no", v(p, "engine", "Vulkan matrix cores"));
        Map<String, Object> caps = (Map<String, Object>) p.get("caps");
        Map<String, Object> vk = (Map<String, Object>) caps.get("vk");
        assertEquals(true, vk.get("fp16")); assertEquals(true, vk.get("intDot")); assertEquals(false, vk.get("coopmat"));
        Map<String, Object> npu = (Map<String, Object>) caps.get("npu");
        assertEquals("Samsung NPU (Exynos AI)", npu.get("vendor")); assertEquals(true, npu.get("present")); assertEquals(false, npu.get("usable"));
        assertTrue(String.valueOf(npu.get("why")).startsWith("Not used"));
        assertEquals("android.hardware.neuralnetworks.IDevice/eden-drv", v(p, "npu", "NNAPI services"));
        String all = Json.json(p);
        assertFalse("no serial number", all.contains("R5CX0000000"));
        assertFalse("only the kept properties", all.contains("Europe/Zagreb"));
        assertEquals("prop", row(p, "soc", "SoC").get("src"));
    }

    @Test public void nothingUnknownIsGuessed() throws Exception {
        Map<String, Object> p = Platform.build("", 1L, "k");
        assertEquals("", v(p, "identity", "Model"));
        assertEquals("none", row(p, "memory", "RAM type").get("src"));
        Map<String, Object> rt = row(p, "memory", "RAM type");
        assertEquals("", rt.get("v"));
        Map<String, Object> np = row(p, "npu", "NPU");
        assertEquals("shell", np.get("need"));
    }

    @Test public void theKeyChangesWithTheFirmwareThePatchAndTheReadLevel() {
        String a = Platform.key("fp1", "2026-11-01", "app");
        assertEquals(a, Platform.key("fp1", "2026-11-01", "app"));
        assertNotEquals(a, Platform.key("fp2", "2026-11-01", "app"));
        assertNotEquals(a, Platform.key("fp1", "2026-12-01", "app"));
        assertNotEquals(a, Platform.key("fp1", "2026-11-01", "shell"));
        assertTrue(a.startsWith(Platform.FORMAT + "|"));
    }

    @Test public void theShellCommandOnlyReads() {
        String c = Platform.cmd();
        for (String w : new String[] { " rm ", " mv ", "setprop", "settings put", " > /", "dd ", "chmod" }) assertFalse(w, c.contains(w));
        assertTrue(c.contains("cmd gpu vkjson") && c.contains("getprop") && c.endsWith("echo '==END'"));
    }

    /** an app may read the build's properties itself (getprop as the app): they count, and the read level stays app */
    @SuppressWarnings("unchecked")
    @Test public void theAppsOwnGetpropCountsAndTheKernelIsUnamesTwoParts() throws Exception {
        String props = "==PROPS\n[ro.product.marketname]: [Galaxy S26]\n[ro.treble.enabled]: [true]\n[ro.boot.hypervisor.vm.supported]: [1]\n[ro.product.first_api_level]: [36]\n[ro.serialno]: [R5CX0000000]\n";
        String raw = res("app-read.txt") + props;
        Map<String, Object> p = Platform.build(raw, 1L, "k");
        assertEquals("app", p.get("level"));
        assertEquals("Galaxy S26", v(p, "identity", "Marketing name"));
        Map<String, Object> pr = (Map<String, Object>) p.get("props");
        assertEquals("true", pr.get("ro.treble.enabled")); assertEquals("1", pr.get("ro.boot.hypervisor.vm.supported")); assertEquals("36", pr.get("ro.product.first_api_level"));
        assertFalse(pr.containsKey("ro.serialno"));
        Map<String, Object> k = (Map<String, Object>) p.get("kernel");
        assertEquals("6.6.50-android15-8-31998796-abS942BXXU1AYA1", k.get("release"));
        assertEquals("#1 SMP PREEMPT", k.get("version"));
    }

    /** every row: when, how far it is proven, and what follows from it; a measured run is the only "verified" */
    @SuppressWarnings("unchecked")
    @Test public void everyRowSaysHowFarItIsProvenAndWhatFollows() throws Exception {
        String meas = "==SRC app\n==MEASURED\nB|8080|chat|MiniCPM5-15B.gguf|gpu|server|true|412.0|18.5|2310|1765000000000|OBSERVED\nB|8081|chat|Qwen3-1.7B.gguf|cpu|server|false|0|0|0|1765000000000|SOURCE\n";
        Map<String, Object> p = Platform.build(res("app-read.txt") + res("shell-read.txt") + meas, 2000L, "k");
        Map<String, Object> m = row(p, "measured", "Port 8080 · gpu build");
        assertEquals("verified", m.get("verification"));
        assertEquals(1765000000000L, ((Number) m.get("at")).longValue());
        assertEquals("MiniCPM5-15B.gguf · reading 412.0 t/s · writing 18.5 t/s · 2310 MB RAM", m.get("v"));
        assertTrue(String.valueOf(m.get("limitation")).contains("real use has not confirmed"));
        Map<String, Object> caps = (Map<String, Object>) ((Map<String, Object>) p.get("caps")).get("measured");
        assertEquals(true, caps.get("gpuRan")); assertEquals(false, caps.get("cpuRan"));
        Map<String, Object> gpu = row(p, "gpu", "GPU");
        assertEquals("observed", gpu.get("verification")); assertEquals(2000L, ((Number) gpu.get("at")).longValue());
        Map<String, Object> fp = row(p, "engine", "Vulkan fp16");
        assertEquals("inferred", fp.get("verification"));
        assertEquals("ggml-vulkan can run fp16 shaders.", fp.get("capability"));
        assertTrue(String.valueOf(fp.get("limitation")).contains("a run of the GPU build proves it"));
        assertTrue(String.valueOf(row(p, "engine", "Vulkan matrix cores").get("limitation")).startsWith("No cooperative-matrix path"));
        assertEquals("Android does not tell apps the RAM type.", row(p, "memory", "RAM type").get("limitation"));
        assertEquals("", row(p, "memory", "RAM type").get("verification"));
        Map<String, Object> app = Platform.build(res("app-read.txt"), 1L, "k");
        assertTrue(String.valueOf(row(app, "gpu", "GPU").get("limitation")).startsWith("Needs wireless debugging"));
    }

    private static final String LIMITS = "==SRC shell\n==LIMITS\nphantom=32\nwatch=null\npsi=some avg10=0.00 avg60=0.12 avg300=0.40 total=1234\n==END\n";

    /** what can stop a job: an answer that is not there stays empty, and the shell's rows say that they need it */
    @Test public void whatCanStopAJobIsToldOnlyWhenThePhoneAnswered() throws Exception {
        String app = res("app-read.txt");
        Map<String, Object> none = Platform.build(app, 1L, "k");
        for (String k : new String[] { "Linux machines", "Memory page", "Background programs", "Memory pressure" }) assertEquals(k, "", v(none, "limits", k));
        assertEquals("shell", row(none, "limits", "Background programs").get("need"));
        Map<String, Object> p = Platform.build(app.replace("==APP\n", "==APP\navf=yes\npageBytes=16384\n") + LIMITS, 1L, "k");
        assertEquals("yes", v(p, "limits", "Linux machines")); assertEquals("16 KB", v(p, "limits", "Memory page"));
        assertEquals("at most 32", v(p, "limits", "Background programs")); assertEquals("can be read", v(p, "limits", "Memory pressure"));
        assertTrue(String.valueOf(row(p, "limits", "Background programs").get("limitation")).contains("long build"));
        Map<String, Object> q = Platform.build(app.replace("==APP\n", "==APP\navf=no\npageBytes=4096\n") + LIMITS.replace("watch=null", "watch=false").replace("psi=some", "psi=cat: no"), 1L, "k");
        assertEquals("no", v(q, "limits", "Linux machines")); assertNull(row(q, "limits", "Memory page").get("limitation"));
        assertEquals("not limited", v(q, "limits", "Background programs")); assertEquals("cannot be read", v(q, "limits", "Memory pressure"));
    }

    /** after an update: only values both reads had, never the names of the firmware itself, and nothing that is a guess */
    @Test public void anUpdateTellsWhatThePhoneAnswersDifferently() throws Exception {
        String a = res("app-read.txt").replace("==APP\n", "==APP\npageBytes=4096\n"), b = a.replace("pageBytes=4096", "pageBytes=16384").replaceFirst("patch=\\S+", "patch=2027-01-01").replaceFirst("display=[^\n]+", "display=NEW");
        String l = Platform.changedLines(Platform.build(a, 1L, "k"), Platform.build(b + LIMITS, 2L, "k2"));
        assertTrue(l, l.contains("limits\tMemory page\t4 KB\t16 KB\n") && l.contains("android\tSecurity patch\t"));
        assertFalse(l, l.contains("Background programs") || l.contains("Build\t") || l.contains("Fingerprint"));
        assertEquals("", Platform.changedLines(Platform.build(a, 1L, "k"), Platform.build(a, 9L, "k")));
        Map<String, Object> p = Platform.build(b + "==SRC app\n==CHANGED\n" + l, 3L, "k2");
        assertEquals("16 KB (before: 4 KB)", v(p, "changed", "Memory page"));
        assertEquals("fp|2026-11-01", Platform.firmware(Platform.key("fp", "2026-11-01", "shell"))); assertEquals("", Platform.firmware("null"));
    }
}
