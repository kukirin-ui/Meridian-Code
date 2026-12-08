package meridian.engine.residency;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import meridian.engine.router.Table;
import org.junit.Before;
import org.junit.Test;

/**
 * The wake script's memory check run for real in sh, on model files of the real sizes (sparse: they take no disk) and a
 * meminfo of the phone's numbers. The case that broke on 2026-12-07: an 18.6 GB MoE on 8080 refused with 5 GB free, though
 * mapped it needs about 3 GB.
 */
public final class WakeShellTest {
    Path home; Residency res; final int port = 8082;

    @Before public void setUp() throws Exception {
        assumeTrue(new File("/bin/sh").canExecute());
        home = Files.createTempDirectory("wakehome");
        Files.createDirectories(home.resolve(".meridian/ports/" + port));
        res = new Residency(Table.read(Files.readString(Paths.get("../router/conf/models.json")), Set.of("core", "chat", "gaming", "parallel", "nullcloud")));
    }

    void model(String name, long bytes, boolean moe) throws Exception {
        try (RandomAccessFile f = new RandomAccessFile(home.resolve(name).toFile(), "rw")) {
            f.write(("GGUF general.architecture qwen3moe " + (moe ? "blk.0.ffn_up_exps.weight blk.0.ffn_gate_exps.weight" : "blk.0.ffn_up.weight")).getBytes(StandardCharsets.US_ASCII));
            f.setLength(bytes);
        }
    }
    void start(String name, String opts) throws Exception {
        Files.writeString(home.resolve(".meridian/ports/" + port + "/start.sh"), "F='" + home.resolve(name) + "'\nOPT=\"" + opts + "\"\necho STARTED\n");
    }
    void meminfo(long availMb, long swapFreeMb, long inactiveMb) throws Exception {
        Files.writeString(home.resolve("meminfo"), "MemTotal:       11800000 kB\nMemAvailable:   " + availMb * 1024 + " kB\nSwapFree:       " + swapFreeMb * 1024 + " kB\nInactive(anon): " + inactiveMb * 1024 + " kB\n");
    }
    String wake(long needMb) throws Exception {
        ProcessBuilder b = new ProcessBuilder("sh", "-c", res.wakeScript(port, null, needMb)).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("MERIDIAN_MEMINFO", home.resolve("meminfo").toString());
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(p.waitFor(30, TimeUnit.SECONDS)); return out;
    }
    static final long GB = 1L << 30;

    @Test public void aMappedMoeStartsWhereTheOldRuleRefusedIt() throws Exception {
        model("moe.gguf", 18_600_000_000L, true); start("moe.gguf", "-np 1 -lm mmap"); meminfo(5000, 0, 0);
        assertEquals("STARTED\n", wake(-1));
    }

    @Test public void aDenseModelIsStillCountedWhole() throws Exception {
        model("dense.gguf", 8 * GB, false); start("dense.gguf", "-np 1"); meminfo(5000, 0, 0);
        String out = wake(-1);
        assertTrue(out, out.endsWith("NOMEM " + (8192 * 12 / 10 + 400) + " 5000 0\n"));
    }

    @Test public void aMoeTheOwnerLockedOrUnmappedIsCountedWhole() throws Exception {
        model("moe.gguf", 18_600_000_000L, true); meminfo(5000, 0, 0);
        for (String o : new String[] { "-np 1 -lm mmap+mlock", "-np 1 -lm none", "-np 1 -lm mlock", "-np 1 --no-mmap" }) {
            start("moe.gguf", o);
            assertTrue(o, wake(-1).contains("NOMEM "));
        }
    }

    @Test public void coresFigureWinsWhenItKnowsTheModel() throws Exception {
        model("dense.gguf", 8 * GB, false); start("dense.gguf", "-np 1"); meminfo(5000, 0, 0);
        assertEquals("STARTED\n", wake(3100));                       // e.g. a MoE Core knows, whatever the file looks like
        assertTrue(wake(9000).contains("NOMEM 9000 5000 0"));
    }

    @Test public void ramPlusCountsWhatBackgroundAppsCanMove() throws Exception {
        model("moe.gguf", 18_600_000_000L, true); start("moe.gguf", "-np 1"); meminfo(2500, 1200, 900);
        String out = wake(-1);
        assertTrue(out, out.contains("RAMPLUS 3072 2500 900") && out.endsWith("STARTED\n"));
    }

    @Test public void aStartWithoutAFileNeedsNothing() throws Exception {
        Files.writeString(home.resolve(".meridian/ports/" + port + "/start.sh"), "echo STARTED\n"); meminfo(100, 0, 0);
        assertEquals("STARTED\n", wake(-1));
        Files.delete(home.resolve(".meridian/ports/" + port + "/start.sh"));
        assertEquals("NOWAKE\n", wake(-1));
    }
}
