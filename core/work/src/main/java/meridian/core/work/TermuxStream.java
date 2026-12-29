package meridian.core.work;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A Termux job whose output comes to Core while it runs: Termux pipes it to a one-time local socket that only accepts the
 * job's own random token. The first line after the token is the job's pid (so cancel can stop it), the output follows, and
 * the last line is "exit N". The old Core WorkService WRAP and its reading loop, as plain Java: the socket side is the
 * phone's, the rest is tested here with a real shell.
 */
public final class TermuxStream {
    private TermuxStream() { }

    /** the most output kept: older output is dropped first, and the record says so */
    public static final int CAP = 40000;
    /** for what Core reads itself and must have whole (a model file's header is 65536 characters): beyond it the job failed */
    public static final int WHOLE = 200000;
    /** Android's own netcat; a test passes the one it has */
    public static final String NC = "/system/bin/toybox nc";

    /** $1 = the script, $2 = the token. The inner sh prints its pid, then becomes bash (same pid), so cancel can stop it.
     *  The port follows this text. */
    public static String wrap(String nc) {
        return "{ printf '%s\\n' \"$2\"; { sh -c 'printf \"pid %s\\n\" $$; exec env DEBIAN_FRONTEND=noninteractive DEBCONF_NONINTERACTIVE_SEEN=true bash -c \"$1\"' meridian \"$1\"; } 2>&1; printf '\\nexit %s\\n' $?; } | "
            + nc + " 127.0.0.1 ";
    }

    public static String token() {
        byte[] b = new byte[16]; new SecureRandom().nextBytes(b);
        StringBuilder t = new StringBuilder(); for (byte x : b) t.append(String.format("%02x", x));
        return t.toString();
    }

    public interface Listener {
        /** the pid, once */ void pid(int pid);
        /** the output so far (trimmed), at most every 250 ms */ void text(String soFar);
    }

    public static final class Result { public int code = -1; public String text = ""; public boolean hadPid; }

    /** true when the connection's first line is the token: only the job's own connection counts */
    public static BufferedReader accept(InputStream in, String token) throws IOException {
        if (in == null || token == null || token.isEmpty() || token.length() > 64) return null;
        BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
        int pos = 0, consumed = 0;
        while (true) {
            int ch = r.read();
            if (ch < 0 || ++consumed > token.length() + 2) return null;
            if (ch == '\n') return pos == token.length() ? r : null;
            if (ch == '\r') continue;
            if (pos >= token.length() || token.charAt(pos++) != ch) return null;
        }
    }

    private static final Pattern EXIT = Pattern.compile("\nexit (\\d+)\\s*$");

    /** reads the job to its end */
    public static Result read(BufferedReader rd, Listener l) throws IOException { return read(rd, l, CAP); }
    public static Result read(BufferedReader rd, Listener l, int cap) throws IOException {
        Result res = new Result();
        StringBuilder sb = new StringBuilder();
        String first = rd.readLine();
        if (first != null && first.startsWith("pid ")) { try { int p = Integer.parseInt(first.substring(4).trim()); res.hadPid = true; if (l != null) l.pid(p); } catch (NumberFormatException e) { /* The text is not a number; the fallback already around this call stands. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Integer.html#parseInt(java.lang.String) */ } }
        else if (first != null) sb.append(first).append('\n');
        char[] buf = new char[8192]; int n; long last = 0;
        while ((n = rd.read(buf)) > 0) {
            sb.append(buf, 0, n);
            if (sb.length() > cap * 2) sb.delete(0, sb.length() - cap);
            long now = System.currentTimeMillis();
            if (l != null && now - last > 250) { last = now; l.text(tail(sb)); }
        }
        Matcher m = EXIT.matcher(sb);
        if (m.find()) res.code = Integer.parseInt(m.group(1));
        res.text = tail(sb, cap);
        return res;
    }

    /** the last line a job wrote itself: the "exit N" that ends every whole output is not its word */
    public static String last(String text) {
        String[] l = String.valueOf(text).split("\n"); int i = l.length - 1;
        while (i >= 0 && l[i].trim().isEmpty()) i--;
        if (i >= 0 && l[i].trim().matches("exit \\d+")) i--;
        while (i >= 0 && l[i].trim().isEmpty()) i--;
        return i < 0 ? "" : l[i].trim();
    }

    public static String tail(CharSequence sb) { return tail(sb, CAP); }
    public static String tail(CharSequence sb, int cap) {
        return sb.length() <= cap ? sb.toString() : "[earlier output trimmed]\n" + sb.subSequence(sb.length() - cap, sb.length());
    }
}
