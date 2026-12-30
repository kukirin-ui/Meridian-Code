package meridian.update.setup;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.File;
import java.io.IOException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Random;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/** Core removed and installed again: what it had downloaded comes back out of Termux's home. A real bash, real sockets. */
public class VaultTest {
    @Rule public TemporaryFolder tmp = new TemporaryFolder();

    private String bash(File home, String script) throws Exception {
        ProcessBuilder b = new ProcessBuilder("bash", "-c", script).redirectErrorStream(true); b.environment().put("HOME", home.getPath());
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8); p.waitFor(); return out.trim();
    }
    private static Map<String, Long> sizes(Map<String, File> f) { Map<String, Long> m = new LinkedHashMap<>(); f.forEach((k, v) -> m.put(k, v.length())); return m; }

    @Test public void whatWasDownloadedOnceComesBack() throws Exception {
        File home = tmp.newFolder("home"), app = tmp.newFolder("app"), again = tmp.newFolder("again");
        byte[] big = new byte[3_000_000]; new Random(7).nextBytes(big); byte[] small = "a\nb\0c".getBytes(StandardCharsets.UTF_8);
        Map<String, File> f = new LinkedHashMap<>(); f.put("model.onnx", new File(app, "model.onnx")); f.put("tokens.txt", new File(app, "tokens.txt"));
        Files.write(f.get("model.onnx").toPath(), big); Files.write(f.get("tokens.txt").toPath(), small);
        Map<String, Long> want = sizes(f);
        try (Vault v = new Vault(f, null)) {
            assertEquals("VAULT kept 2 of 2", bash(home, v.keep("voice", want))); assertEquals(2, v.moved().size());
            assertEquals("the second time nothing travels", "VAULT kept 2 of 2", bash(home, v.keep("voice", want))); assertEquals(2, v.moved().size());
        }
        assertTrue(f.get("model.onnx").delete() && f.get("tokens.txt").delete());
        try (Vault v = new Vault(f, (n, in) -> Files.write(new File(again, n).toPath(), in.readNBytes((int) (long) want.get(n))))) {
            assertEquals("VAULT sent 2 of 2", bash(home, v.bring("voice", want)));
        }
        assertArrayEquals(big, Files.readAllBytes(new File(again, "model.onnx").toPath())); assertArrayEquals(small, Files.readAllBytes(new File(again, "tokens.txt").toPath()));
    }

    @Test public void aFileThatIsNotRightIsNotCountedAndAnEmptyVaultSaysSo() throws Exception {
        File home = tmp.newFolder("home"); Map<String, File> f = new LinkedHashMap<>(); f.put("a.bin", new File(tmp.getRoot(), "gone"));
        Map<String, Long> want = new LinkedHashMap<>(); want.put("a.bin", 5L);
        try (Vault v = new Vault(f, (n, in) -> { throw new IOException("a.bin did not match its checksum"); })) {
            assertEquals("VAULT sent 0 of 1", bash(home, v.bring("ears", want)));
            File d = new File(home, ".meridian/vault/ears"); assertTrue(d.mkdirs()); Files.write(new File(d, "a.bin").toPath(), new byte[5]);
            assertEquals("VAULT sent 0 of 1", bash(home, v.bring("ears", want))); assertTrue(v.why(), v.why().contains("checksum")); assertTrue(v.moved().isEmpty());
        }
        try (Vault v = new Vault(f, null)) {
            assertEquals("a file Core has not is not half kept", "VAULT kept 0 of 1", bash(home, v.keep("wake", want)));
            assertEquals(0, new File(home, ".meridian/vault/wake").list().length);
        }
    }

    @Test public void onlyFilesOnTheListHaveAnAnswer() throws Exception {
        Map<String, File> f = new LinkedHashMap<>(); f.put("a.bin", tmp.newFile("a.bin"));
        File secret = tmp.newFile("secret"); Files.write(secret.toPath(), "x".getBytes());
        try (Vault v = new Vault(f, null)) {
            String s = v.keep("p", sizes(f)); int port = Integer.parseInt(s.replaceAll("(?s).*127\\.0\\.0\\.1/(\\d+).*", "$1"));
            for (String n : Arrays.asList("secret", "../secret", secret.getPath())) try (Socket so = new Socket("127.0.0.1", port)) {
                so.getOutputStream().write((n + "\n").getBytes()); assertEquals(n, -1, so.getInputStream().read());
            }
            assertFalse(v.moved().contains("secret"));
        }
        for (String n : Arrays.asList("../x", "a b", "a;id", "")) {
            f.clear(); f.put(n, secret);
            try { new Vault(f, null).close(); fail(n); } catch (IOException e) { assertTrue(e.getMessage().contains("does not take")); }
        }
    }

    @Test public void rejectsUnauthenticatedLocalConnection() throws Exception {
        File payload = tmp.newFile("model.bin");
        Files.write(payload.toPath(), "secret-bytes".getBytes(StandardCharsets.UTF_8));
        Map<String, File> f = new LinkedHashMap<>(); f.put("model.bin", payload);
        try (Vault v = new Vault(f, null)) {
            String s = v.keep("p", sizes(f));
            int port = Integer.parseInt(s.replaceAll("(?s).*127\\.0\\.0\\.1/(\\d+).*", "$1"));
            try (Socket so = new Socket("127.0.0.1", port)) {
                so.getOutputStream().write("model.bin\n".getBytes(StandardCharsets.UTF_8));
                assertEquals("unauthenticated client must receive EOF", -1, so.getInputStream().read());
            }
            assertTrue("unauthenticated client must not move file", v.moved().isEmpty());
        }
        final boolean[] called = { false };
        try (Vault v = new Vault(f, (n, in) -> { called[0] = true; })) {
            String s = v.bring("p", sizes(f));
            int port = Integer.parseInt(s.replaceAll("(?s).*127\\.0\\.0\\.1/(\\d+).*", "$1"));
            try (Socket so = new Socket("127.0.0.1", port)) {
                so.getOutputStream().write("model.bin\nforged".getBytes(StandardCharsets.UTF_8));
                so.shutdownOutput();
                assertEquals("unauthenticated bring must receive EOF", -1, so.getInputStream().read());
            }
            assertFalse("unauthenticated bring must not invoke taker", called[0]);
        }
    }
}
