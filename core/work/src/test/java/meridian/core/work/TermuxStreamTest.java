package meridian.core.work;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assume.assumeTrue;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.Test;

/** The wrap in a real shell, through a real local socket: the token, the pid, the output and the exit code come back. */
public class TermuxStreamTest {
    /** the wrap needs netcat with -N (close after the end of input), as Termux's netcat-openbsd has; elsewhere the
     *  real-socket cases are skipped with that reason, the rest still run */
    static boolean ncHasN() {
        try {
            Process p = new ProcessBuilder("bash", "-c", "command -v nc >/dev/null && nc -h 2>&1 | grep -q -- '-N'").start();
            return p.waitFor() == 0;
        } catch (Exception e) { return false; }
    }

    static TermuxStream.Result run(String script, String nc) throws Exception {
        try (ServerSocket ss = new ServerSocket(0, 2, InetAddress.getByName("127.0.0.1"))) {
            ss.setSoTimeout(15000);
            String token = TermuxStream.token();
            new ProcessBuilder("bash", "-c", TermuxStream.wrap(nc) + ss.getLocalPort(), "meridian", script, token).redirectErrorStream(true).start();
            try (Socket so = ss.accept()) {
                BufferedReader rd = TermuxStream.accept(so.getInputStream(), token);
                AtomicInteger pid = new AtomicInteger();
                TermuxStream.Result r = TermuxStream.read(rd, new TermuxStream.Listener() { public void pid(int p) { pid.set(p); } public void text(String s) { } });
                assertTrue(r.hadPid && pid.get() > 0);
                return r;
            }
        }
    }

    @Test public void outputAndExitCodeComeBack() throws Exception {
        assumeTrue("needs nc with -N (netcat-openbsd), not installed here", ncHasN());
        TermuxStream.Result r = run("echo hello; echo err >&2; exit 3", "nc -N");
        assertEquals(3, r.code);
        assertTrue(r.text, r.text.startsWith("hello\nerr\n") && r.text.endsWith("\nexit 3\n"));
        assertEquals(0, run("true", "nc -N").code);
    }

    @Test public void anotherConnectionIsNotTheJob() throws Exception {
        assertNull(TermuxStream.accept(new ByteArrayInputStream("not-the-token\npid 1\n".getBytes(StandardCharsets.UTF_8)), "abc"));
    }

    @Test public void oversizedAuthenticationLineIsRejectedWithoutConsumingItAll() throws Exception {
        byte[] bytes = new byte[1_000_000];
        java.util.Arrays.fill(bytes, (byte) '\r');
        byte[] token = "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8);
        System.arraycopy(token, 0, bytes, 0, token.length);
        ByteArrayInputStream in = new ByteArrayInputStream(bytes);
        assertNull(TermuxStream.accept(in, "0123456789abcdef0123456789abcdef"));
        assertTrue("the token parser must reject an untrusted line before buffering it all", in.available() > 0);
    }

    @Test public void longOutputKeepsItsEnd() {
        StringBuilder b = new StringBuilder(); for (int i = 0; i < 50000; i++) b.append('x'); b.append("END");
        String t = TermuxStream.tail(b);
        assertTrue(t.startsWith("[earlier output trimmed]\n") && t.endsWith("END") && t.length() < TermuxStream.CAP + 40);
    }
    /** S26, 29 December 2026: every change of a port said "Not set: exit 0", Fit showed "?" and a downloaded model was never set */
    @Test public void theLastLineIsTheJobsOwn() {
        assertEquals("OK 8080 MODEL a.gguf", TermuxStream.last("loading\nOK 8080 MODEL a.gguf\n\nexit 0"));
        assertEquals("OFF", TermuxStream.last("OFF\nexit 0\n")); assertEquals("PROGRESS 5 10 1", TermuxStream.last("PROGRESS 4 10 1\nPROGRESS 5 10 1\n"));
        assertEquals("", TermuxStream.last("exit 1")); assertEquals("", TermuxStream.last("")); assertEquals("exit 3", TermuxStream.last("exit 3\nexit 0"));
    }
}
