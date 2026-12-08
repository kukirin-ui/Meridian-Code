package meridian.engine.residency;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import meridian.engine.router.Table;

/**
 * How an idle server goes to sleep (the old Chat 3.0.37 Framework). Every server that starts launches its watcher,
 * ~/.meridian/ports/idle-watch.sh PORT LOG, detached; it reads ~/.meridian/ports/PORT/idle every minute and stops the
 * server after that many minutes without a request (a "POST /" line in its log) and without a slot at work. It runs in
 * Termux, so it holds while no Meridian app is running. One watcher per port (watch.pid).
 */
public final class Sleep {
    private Sleep() { }

    /** the watcher script (src/main/resources/.../idle-watch.sh, the old one word for word but its header line) */
    public static String watcher() {
        try (InputStream in = Sleep.class.getResourceAsStream("idle-watch.sh")) { return new String(in.readAllBytes(), StandardCharsets.UTF_8); }
        catch (IOException | NullPointerException e) { throw new IllegalStateException("idle-watch.sh is missing from the build", e); }
    }

    /** Termux lines that write the watcher and every server's idle minutes (the rule of Residency.idle: one rule, not
     *  Chat's second copy of it). Small: the start scripts are written per port, by the start itself. */
    public static String writeAll(Residency r, Table t, String engineJson) {
        String d = "$HOME/.meridian/ports";
        StringBuilder b = new StringBuilder("mkdir -p \"" + d + "\"; printf %s '" + Base64.getEncoder().encodeToString(watcher().getBytes(StandardCharsets.UTF_8)) + "' | base64 -d > \"" + d + "/idle-watch.sh\"\n");
        for (Table.Server s : t.servers)
            b.append("mkdir -p \"").append(d).append('/').append(s.port).append("\"; echo ").append(r.idle(s.port, engineJson)).append(" > \"").append(d).append('/').append(s.port).append("/idle\"\n");
        return b.toString();
    }

    /** the line a server's start ends with once it is up: its watcher, detached (L is the server's log in that script) */
    public static String launch(int port) {
        return "W=$HOME/.meridian/ports/idle-watch.sh; [ -f \"$W\" ] && (setsid nohup sh \"$W\" " + port + " \"$L\" >/dev/null 2>&1 < /dev/null &); ";
    }
}
