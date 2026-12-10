package meridian.update.setup;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

import meridian.bus.ports.Ports;

import org.junit.Test;

/** `--check` only looks. The recorded inventory is what a finished phone prints, and the parser reads that line. */
public class InventoryTest {
    static final String SCRIPT = "src/main/resources/termux/meridian-setup.sh";
    static final String BIN = "#!/bin/sh\nexit 0\n";
    static final String MODEL = "model-bytes";
    static final String MODEL_SHA = "357e5d6fafa34d27360fec24b4326d3534905e33c6acdee60198fb078b7b79e5";
    static final String BIN_SHA = "306c6ca7407560340797866e077e053627ad409277d1b9da58106fce4cf717cb";
    static final String[] PORTS = { "8080", "8081", "8082", "8083", "8084", "8085" };
    static final String[][] PKGS = {
        { "llama-cpp", "0.0.1" }, { "python", "3.12.0" }, { "nodejs", "22.0.0" }, { "clang", "18.0.0" },
        { "make", "4.4" }, { "curl", "8.5.0" }, { "util-linux", "2.39" } };

    static String sample() throws Exception {
        try (InputStream in = InventoryTest.class.getResourceAsStream("/inventory-sample.json")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).trim();
        }
    }

    @Test public void theRecordedSampleParses() throws Exception {
        String line = sample();
        Inventory inv = Inventory.parse(line);
        assertEquals(1, inv.schema);
        assertEquals("3", inv.bundle);
        assertEquals(0, inv.old.size());
        assertEquals("ok", inv.item("pkg:llama-cpp").state);
        assertEquals("0.0.1", inv.item("pkg:llama-cpp").have);
        assertEquals("ok", inv.item("termux:api").state);
        assertNull(inv.item("termux:api").have);
        assertEquals("ok", inv.item("model:embedding").sha);
        assertEquals("Qwen3-Embedding-0.6B-Q8_0.gguf", inv.item("model:embedding").file);
        for (String p : PORTS) assertEquals("ok", inv.item("bin:" + p).state);
        assertEquals(Integer.valueOf(2), inv.item("search:index").cards);
        assertEquals(Integer.valueOf(2), inv.item("search:index").of);
        assertEquals("ok", inv.item("search:up").state);
        Inventory again = Inventory.fromOutput("STEP 1/6 Termux packages\n" + line + "\n");
        assertEquals("3", again.bundle);
        assertEquals(inv.items.size(), again.items.size());
        assertEquals("Qwen3-Embedding-0.6B-Q8_0.gguf", again.item("model:embedding").file);
    }

    @Test public void checkTwiceOnAFinishedPhoneIsTheSameAndAllOk() throws Exception {
        Path tmp = Files.createTempDirectory("setup-ok");
        try {
            Phone phone = finished(tmp);
            String a = phone.check();
            String b = phone.check();
            assertEquals(a, b);
            assertEquals(sample(), a.trim());
            Inventory inv = Inventory.fromOutput(a);
            for (Inventory.Item i : inv.items) assertEquals(i.id, "ok", i.state);
            String before = snap(phone.home);
            phone.check();
            assertEquals(before, snap(phone.home));
        } finally { delete(tmp); }
    }

    @Test public void aFreshPhoneIsUnchangedAndNothingIsInstalled() throws Exception {
        Path tmp = Files.createTempDirectory("setup-new");
        try {
            Phone phone = fresh(tmp);
            String before = snap(phone.home);
            String a = phone.check();
            String b = phone.check();
            assertEquals(a, b);
            assertEquals(before, snap(phone.home));
            Inventory inv = Inventory.fromOutput(a);
            assertNull(inv.bundle);
            assertEquals(0, inv.old.size());
            assertEquals("missing", inv.item("pkg:llama-cpp").state);
            assertEquals("0.0.1", inv.item("pkg:llama-cpp").want);
            assertEquals("missing", inv.item("termux:api").state);
            assertEquals("missing", inv.item("model:embedding").state);
            assertEquals("wrong", inv.item("model:embedding").sha);
            assertEquals("missing", inv.item("bin:8082").state);
            assertEquals("missing", inv.item("search:index").state);
            assertEquals(Integer.valueOf(0), inv.item("search:index").cards);
            assertEquals(Integer.valueOf(2), inv.item("search:index").of);
            assertEquals("down", inv.item("search:up").state);
        } finally { delete(tmp); }
    }

    @Test public void aChangedBinaryIsOldAndALeftoverIsOnlyListed() throws Exception {
        Path tmp = Files.createTempDirectory("setup-old");
        try {
            Phone phone = finished(tmp);
            Files.writeString(phone.home.resolve(".meridian/bin/8082/llama-server"), "nope\n");
            Path boot = phone.home.resolve(".termux/boot/old-start.sh");
            Files.createDirectories(boot.getParent());
            Files.writeString(boot, "boot\n");
            Path retired = phone.home.resolve(".meridian/reranker-8089.sh");
            Files.writeString(retired, "old\n");
            Files.writeString(phone.want, Files.readString(phone.want) + "retired 8089\n");
            String text = phone.check();
            Inventory inv = Inventory.fromOutput(text);
            assertEquals("old", inv.item("bin:8082").state);
            for (String p : PORTS) if (!"8082".equals(p)) assertEquals(p, "ok", inv.item("bin:" + p).state);
            assertEquals(2, inv.old.size());
            assertTrue(inv.old.get(0).path.endsWith("reranker-8089.sh") && inv.old.get(0).bytes == 4);
            assertTrue(inv.old.get(1).path.endsWith("old-start.sh") && inv.old.get(1).bytes == 5);
            assertEquals("left by an older Meridian", inv.old.get(0).what);
            assertEquals("boot\n", Files.readString(boot));
            assertEquals("old\n", Files.readString(retired));
            assertEquals(text, phone.check());
        } finally { delete(tmp); }
    }

    @Test public void theRecordedInventoryBecomesSetupSteps() throws Exception {
        Inventory inv = Inventory.parse(sample());
        List<Inventory.Step> steps = inv.steps();
        assertEquals(inv.items.size(), steps.size());
        assertTrue(inv.ready("3"));
        assertFalse("an older bundle is not this Core", inv.ready("2"));
        assertEquals(List.of(), inv.needs());
        Inventory.Step llama = step(steps, "pkg:llama-cpp");
        assertEquals("llama-cpp is installed (0.0.1).", llama.words);
        assertEquals("The search index is ready (2 of 2 cards).", step(steps, "search:index").words);
        assertEquals("Search answers.", step(steps, "search:up").words);
        assertEquals("The cpu build is installed.", step(steps, "bin:" + Ports.named("cpu")).words);
        String bad = sample()
            .replace("\"id\":\"model:embedding\",\"state\":\"ok\"", "\"id\":\"model:embedding\",\"state\":\"missing\"")
            .replace("\"id\":\"bin:" + Ports.named("cpu") + "\",\"state\":\"ok\"", "\"id\":\"bin:" + Ports.named("cpu") + "\",\"state\":\"old\"")
            .replace("\"id\":\"search:index\",\"state\":\"ok\",\"cards\":2,\"of\":2", "\"id\":\"search:index\",\"state\":\"partial\",\"cards\":1,\"of\":2")
            .replace("\"id\":\"search:up\",\"state\":\"ok\"", "\"id\":\"search:up\",\"state\":\"down\"");
        Inventory broken = Inventory.parse(bad);
        assertFalse(broken.ready("3"));
        assertEquals(List.of("model:embedding", "bin:" + Ports.named("cpu")), broken.needs());
        assertEquals("Qwen3-Embedding-0.6B-Q8_0.gguf is not on the phone.", step(broken.steps(), "model:embedding").words);
        assertEquals("The cpu build is out of date.", step(broken.steps(), "bin:" + Ports.named("cpu")).words);
        assertEquals("The search index is half built (1 of 2 cards).", step(broken.steps(), "search:index").words);
        assertEquals("Search does not answer.", step(broken.steps(), "search:up").words);
        String sh = Files.readString(Path.of(SCRIPT));
        for (String[] row : Ports.MODELS) assertFalse("the setup script holds no port of its own", sh.contains(row[0]));
    }

    @Test public void theWantFileIsWhatThisCoreBrings() {
        String w = Inventory.want("{\"embedding\":[{\"name\":\"m.gguf\",\"sha\":\"abc\",\"size\":11}]}", 3);
        assertTrue(w.startsWith("bundle 3\n"));
        assertTrue(w.contains("pkg llama-cpp\n"));
        assertTrue(w.contains("model embedding m.gguf abc 11\n"));
        assertTrue(w.contains("bin " + Ports.named("main") + "\n"));
        assertTrue(w.contains("bin " + Ports.named("cpu") + "\n"));
        assertTrue(w.contains("bin " + Ports.model("embedding") + "\n"));
        assertTrue(w.contains("search 0 " + Ports.model("search") + "\n"));
        assertFalse("the search index is not a llama server", w.contains("bin " + Ports.model("search") + "\n"));
    }

    static Inventory.Step step(List<Inventory.Step> steps, String id) {
        for (Inventory.Step s : steps) if (id.equals(s.id)) return s;
        fail(id); return null;
    }

    static final class Phone {
        final Path home, want, bin, dpkg;
        final boolean up, api;
        Phone(Path home, Path want, Path bin, Path dpkg, boolean up, boolean api) {
            this.home = home; this.want = want; this.bin = bin; this.dpkg = dpkg; this.up = up; this.api = api;
        }
        String check() throws Exception {
            List<String> cmd = List.of("bash", SCRIPT, "--check", want.toString());
            ProcessBuilder pb = new ProcessBuilder(cmd);
            Map<String, String> env = pb.environment();
            env.put("HOME", home.toString());
            env.put("PATH", bin + ":/usr/bin:/bin");
            env.put("MERIDIAN_DPKG", dpkg.toString());
            env.put("MERIDIAN_SEARCH_UP", up ? "1" : "0");
            pb.redirectErrorStream(true);
            Process p = pb.start();
            String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            assertEquals(out, 0, p.waitFor());
            return out;
        }
    }

    static Phone finished(Path tmp) throws Exception { return phone(tmp, true, true, true); }
    static Phone fresh(Path tmp) throws Exception { return phone(tmp, false, false, false); }

    static Phone phone(Path tmp, boolean installed, boolean up, boolean api) throws Exception {
        Path home = tmp.resolve("home"), bin = tmp.resolve("bin"), dpkg = tmp.resolve("dpkg"), want = tmp.resolve("want");
        Files.createDirectories(home); Files.createDirectories(bin); Files.createDirectories(dpkg);
        StringBuilder w = new StringBuilder("bundle 3\n");
        for (String[] pkg : PKGS) {
            w.append("pkg ").append(pkg[0]).append(' ').append(pkg[1]).append('\n');
            if (installed) Files.writeString(dpkg.resolve(pkg[0]), pkg[1]);
        }
        if (installed) Files.writeString(dpkg.resolve("termux-api"), "0.1");
        w.append("model embedding Qwen3-Embedding-0.6B-Q8_0.gguf ").append(MODEL_SHA).append(" 11\n");
        for (String p : PORTS) w.append("bin ").append(p).append(' ').append(BIN_SHA).append('\n');
        w.append("search 2 8086\n");
        Files.writeString(want, w.toString());
        Files.writeString(bin.resolve("dpkg"), "#!/bin/sh\nname=\n[ \"$1\" = -s ] && name=$2\nf=\"${MERIDIAN_DPKG:?}/$name\"\n[ -f \"$f\" ] || exit 1\nprintf 'Package: %s\\nVersion: %s\\n' \"$name\" \"$(cat \"$f\")\"\n");
        Files.writeString(bin.resolve("curl"), "#!/bin/sh\n[ \"${MERIDIAN_SEARCH_UP:-}\" = 1 ] && exit 0\nexit 1\n");
        if (api) Files.writeString(bin.resolve("termux-battery-status"), "#!/bin/sh\nexit 0\n");
        for (String name : List.of("dpkg", "curl", "termux-battery-status")) {
            Path f = bin.resolve(name);
            if (Files.exists(f)) f.toFile().setExecutable(true);
        }
        if (installed) {
            Path m = home.resolve(".meridian");
            Files.createDirectories(m);
            Files.writeString(m.resolve("installed.json"), "{\"bundle\":\"3\",\"models\":[],\"at\":1}");
            Files.writeString(m.resolve("cards-test.vec"), "{\"n\":2,\"pack\":\"t\"}\na\nb\n");
            Files.createDirectories(home.resolve("models"));
            Files.writeString(home.resolve("models/Qwen3-Embedding-0.6B-Q8_0.gguf"), MODEL);
            for (String p : PORTS) {
                Path server = m.resolve("bin").resolve(p).resolve("llama-server");
                Files.createDirectories(server.getParent());
                Files.writeString(server, BIN);
                server.toFile().setExecutable(true);
            }
        }
        return new Phone(home, want, bin, dpkg, up, api);
    }

    static String snap(Path home) throws Exception {
        List<String> lines = new ArrayList<>();
        if (Files.exists(home)) try (var w = Files.walk(home)) {
            w.sorted().forEach(p -> {
                try {
                    String rel = home.relativize(p).toString();
                    if (Files.isDirectory(p)) lines.add("d " + rel);
                    else lines.add("f " + rel + " " + Files.size(p) + " " + sha(p));
                } catch (Exception e) { throw new RuntimeException(e); }
            });
        }
        return String.join("\n", lines);
    }

    static String sha(Path p) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(p));
        StringBuilder b = new StringBuilder();
        for (byte x : d) b.append(String.format("%02x", x));
        return b.toString();
    }

    static void delete(Path p) throws Exception {
        if (!Files.exists(p)) return;
        try (var w = Files.walk(p)) { w.sorted(Comparator.reverseOrder()).forEach(x -> { try { Files.deleteIfExists(x); } catch (Exception ignored) { } }); }
    }
}
