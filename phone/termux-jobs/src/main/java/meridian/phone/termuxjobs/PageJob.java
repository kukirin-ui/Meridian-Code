package meridian.phone.termuxjobs;

import java.security.SecureRandom;
import java.util.Locale;

/**
 * One Termux job at a time: what the page's startJob, jobStatus and cancelJob see. Written in Java from the old Chat app's
 * smali (MainActivity: the static fields C..M, methods c, h, q, G, H, N; the classes s and t; TermuxResult), behaviour
 * kept, strings word for word (they still say "Parallel": the old Chat app carried Parallel's text). The Android side
 * (the RUN_COMMAND intent, the result broadcast, the socket the live output comes in on) is TermuxBridge in src/android;
 * everything that decides is here, tested on the JVM.
 */
public final class PageJob {
    /** the old MainActivity.C: one lock for all job state */
    public final Object lock = new Object();
    /** D out, E gen, F code, G done, H busy, J token, K started (a line came back) */
    public volatile String out = "", token = "", owner = "legacy";
    public volatile int gen = 0, code = -1;
    private long stoppedAtMs = 0L;
    public volatile boolean done = false, busy = false, started = false;

    public static final int MAX_CMD = 100000, MAX_OUT = 24000, KEEP_OUT = 23975;
    public static final String TRIMMED = "[earlier output trimmed]";

    /** h: why a command cannot be run, or null */
    public static String refuse(String cmd) {
        if (cmd != null && cmd.indexOf(0) >= 0) return "That command contains a character the shell cannot run.";
        if (cmd != null && cmd.length() > MAX_CMD) return "That command is too long to run from here.";
        return null;
    }

    /** Stable page-owner key for the optional owner-scoped bridge methods. */
    public static boolean validOwner(String owner) {
        return owner != null && owner.matches("[A-Za-z0-9._-]{1,48}");
    }

    /** q: the output the page gets, its end kept when it is long */
    public static String trim(String s) {
        if (s == null) return "";
        if (s.length() <= MAX_OUT) return s;
        return "[earlier output trimmed]\n" + s.substring(s.length() - KEEP_OUT);
    }

    /** N: a shell single-quoted word */
    public static String quote(String s) { return "'" + s.replace("'", "'\\''") + "'"; }

    /** H: 24 hex digits from SecureRandom */
    public static String token(SecureRandom r) {
        byte[] b = new byte[12]; r.nextBytes(b); StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format(Locale.US, "%02x", x & 0xff));
        return s.toString();
    }

    /**
     * c: the script Termux runs for one command. port: the local socket the live output is sent to (0: none, the output
     * comes only with the result); token: the job's token, the first line on that socket; marker: the here-document's end.
     * A code file left by an earlier command is removed before this one runs. If this run does not leave a numeric code,
     * the script exits 1. A missing code is not a successful command (POSIX sh, ${parameter:-word} would have substituted 0).
     */
    public static String script(String cmd, int port, String token, String marker) {
        if (cmd == null) cmd = "";
        String tokenLine = "printf \'%s\\n\' \'" + token + "\'";
        String nc = "/system/bin/toybox nc 127.0.0.1 " + port;
        String ping = port > 0 ? "{ " + tokenLine + "; } | /system/bin/toybox nc -w 2 127.0.0.1 " + port + " >/dev/null 2>&1 || true\n" : "";
        String run = port > 0
            ? "if [ -x /system/bin/script ]; then { " + tokenLine + "; /system/bin/script -q -c \"bash \\\"$HOME/.meridian/run.sh\\\"\" \"$HOME/.meridian/live.log\"; } | " + nc + "; status=${PIPESTATUS[0]}; elif command -v script >/dev/null 2>&1; then { " + tokenLine + "; script -q -f -c \"bash \\\"$HOME/.meridian/run.sh\\\"\" \"$HOME/.meridian/live.log\"; } | " + nc + "; status=${PIPESTATUS[0]}; else bash \"$HOME/.meridian/run.sh\" > \"$HOME/.meridian/live.log\" 2>&1 & pid=$!; pos=0; while kill -0 \"$pid\" 2>/dev/null; do size=$(wc -c < \"$HOME/.meridian/live.log\" 2>/dev/null || echo 0); if [ \"$size\" -gt \"$pos\" ]; then { " + tokenLine + "; tail -c +$((pos+1)) \"$HOME/.meridian/live.log\"; } | " + nc + " || true; pos=$size; fi; sleep 0.4; done; wait \"$pid\"; status=$?; fi\n"
            : "bash \"$HOME/.meridian/run.sh\" > \"$HOME/.meridian/live.log\" 2>&1; status=$?\n";
        return "export DEBIAN_FRONTEND=noninteractive; export DEBCONF_NONINTERACTIVE_SEEN=true; mkdir -p \"$PREFIX/etc/apt/apt.conf.d\" \"$PREFIX/etc/dpkg/dpkg.cfg.d\" \"$HOME/.meridian\" 2>/dev/null; printf \'%s\\n\' \'Dpkg::Options {\"--force-confdef\";\"--force-confold\";};\' > \"$PREFIX/etc/apt/apt.conf.d/99meridian\" 2>/dev/null; printf \'%s\\n\' \'force-confdef\' \'force-confold\' > \"$PREFIX/etc/dpkg/dpkg.cfg.d/99meridian\" 2>/dev/null; printf -- %s " + quote(cmd) + " > \"$HOME/.meridian/cmd.sh\"\ncat > \"$HOME/.meridian/run.sh\" << \'" + marker + "\'\nbash \"$HOME/.meridian/cmd.sh\" </dev/null & p=$!\necho $p > \"$HOME/.meridian/pid\"\nwait $p; rc=$?\nrm -f \"$HOME/.meridian/pid\"\necho $rc > \"$HOME/.meridian/code\"\n" + marker + "\n" + ping
            + "alive=0; for d in /proc/[0-9]*; do c=$(cat \"$d/comm\" 2>/dev/null) || continue; case \"$c\" in apt|apt-get|dpkg) alive=1;; esac; done; "
            + (cmd.matches("(?s).*(\\bpkg\\b|\\bapt-get\\b|\\bapt\\b|\\bdpkg\\b).*") ? "if [ \"$alive\" = 1 ]; then echo \'Another package command is still running in Termux. Wait for it, or stop it there, then run this again.\'; exit 75; fi; rm -f \"$PREFIX/var/lib/dpkg/lock-frontend\" \"$PREFIX/var/lib/dpkg/lock\" \"$PREFIX/var/cache/apt/archives/lock\" \"$PREFIX/var/lib/apt/lists/lock\"; dpkg --configure -a --force-confdef --force-confold || true\n" : "if [ \"$alive\" = 0 ] && { [ -e \"$PREFIX/var/lib/dpkg/lock-frontend\" ] || [ -e \"$PREFIX/var/lib/dpkg/lock\" ]; }; then rm -f \"$PREFIX/var/lib/dpkg/lock-frontend\" \"$PREFIX/var/lib/dpkg/lock\" \"$PREFIX/var/cache/apt/archives/lock\" \"$PREFIX/var/lib/apt/lists/lock\"; fi\n")
            + "rm -f \"$HOME/.meridian/code\"\n: > \"$HOME/.meridian/live.log\"\n" + run + "bytes=$(wc -c < \"$HOME/.meridian/live.log\" 2>/dev/null || echo 0)\nif [ \"$bytes\" -gt 40000 ]; then printf \'%s\\n\' \'[earlier output trimmed]\'; tail -c 40000 \"$HOME/.meridian/live.log\"; else cat \"$HOME/.meridian/live.log\"; fi\nif [ -f \"$HOME/.meridian/code\" ]; then status=$(cat \"$HOME/.meridian/code\"); fi\ncase \"$status\" in ''|*[!0-9]*) exit 1;; *) exit \"$status\";; esac\n";
    }

    /* ---------------------------------------------------------------- the job's life */

    /** c's start: a new generation, nothing out yet; legacy callers retain the legacy owner. */
    public int begin() { return begin("legacy"); }

    /** Start a generation for a named page owner. */
    public int begin(String owner) {
        if (!validOwner(owner)) throw new IllegalArgumentException("owner");
        synchronized (lock) { gen++; this.owner = owner; done = false; out = ""; code = -1; started = false; stoppedAtMs = 0L; return gen; }
    }

    /** True only while this exact generation is still held by the named owner. */
    public boolean owns(String owner, int generation) {
        synchronized (lock) { return validOwner(owner) && this.owner.equals(owner) && gen == generation; }
    }

    /** owns, or the job this page had until it was stopped or never started: its last words are still for this page, until the next job */
    public boolean mayRead(String owner, int generation) {
        synchronized (lock) { return validOwner(owner) && this.owner.equals(owner) && (gen == generation || done && ended == generation && gen == generation + 1); }
    }
    private int ended = -1;

    /** the job ends with this text and code (a refusal before the start) */
    public void end(String text, int c) { synchronized (lock) { out = text; code = c; done = true; lock.notifyAll(); } }

    /** G: the live output so far, while the job runs */
    public void live(StringBuilder sb, boolean cut) {
        String o = sb.toString();
        if (cut && !o.startsWith(TRIMMED)) o = "[earlier output trimmed]\n".concat(o);
        o = trim(o);
        synchronized (lock) { if (!done) out = o; }
    }

    /** s: 20 s after the start, a job that never sent a line never started */
    public boolean timeout(int g) {
        synchronized (lock) {
            if (g != gen || done || started) return false;
            out = "Termux blocked Parallel: the command never started. Tap Fix Termux connection, then run this again."; code = 1; done = true; ended = gen++; lock.notifyAll();
            return true;
        }
    }

    /** Release the one-slot fallback after a cancellation's kill command has had time to reach Termux. */
    public boolean releaseIfReady() { return releaseIfReady(System.currentTimeMillis()); }

    /** Clock-injected form for tests; a cancelled slot has a short grace period to avoid overlapping its kill. */
    boolean releaseIfReady(long nowMs) {
        synchronized (lock) {
            if (!done) return false;
            if (code == 130 && stoppedAtMs > 0L && nowMs - stoppedAtMs < 1500L) return false;
            busy = false;
            return true;
        }
    }

    long stoppedAtMs() { synchronized (lock) { return stoppedAtMs; } }

    /** jobStatus: {done, out (with "\nexit CODE" when done), code}; a done job frees the slot after any cancellation kill grace period */
    public String status() {
        boolean d; String o; int c;
        synchronized (lock) { d = done; o = out; c = code; }
        releaseIfReady();
        String t = trim(o);
        return "{\"done\":" + d + ",\"out\":" + json(d ? t + "\nexit " + c : t) + ",\"code\":" + c + "}";
    }

    /** cancelJob's state step: a running job of generation g is stopped by the owner (130); whether one was running */
    public boolean stopped(int g) {
        return stopped(g, "legacy");
    }

    /** Owner-scoped stop: a stale page cannot cancel a later page's generation. */
    public boolean stopped(int g, String owner) {
        synchronized (lock) {
            if (g != gen || done || !validOwner(owner) || !this.owner.equals(owner)) return false;
            out = out + "\n[stopped by you]"; code = 130; done = true; stoppedAtMs = System.currentTimeMillis(); ended = gen++; lock.notifyAll(); return true;
        }
    }

    /** TermuxResult: Termux's answer for generation g. err != -1: Termux refused it (errmsg); else stdout, stderr, exit code */
    public void result(int g, int err, String errmsg, String stdout, String stderr, int exitCode, String stdoutOriginalLength) {
        synchronized (lock) { if (g != gen) return; }
        String text; int c = -1;
        if (err != -1) {
            text = "Termux blocked Parallel before the command started. Tap Fix Termux connection, then run this again." + (errmsg != null && errmsg.length() > 0 ? "\n\n" + errmsg.trim() : "");
            c = 1;
        } else {
            text = stdout == null ? "" : stdout;
            if (stderr != null && stderr.length() > 0) { if (text.length() > 0) text = text.concat("\n"); text = text + stderr; }
            c = exitCode;
            if (text.length() == 0 && stdoutOriginalLength != null && stdoutOriginalLength.length() > 1) text = out;   // Termux cut it: the live output stays
        }
        synchronized (lock) { out = trim(text); code = c; done = true; lock.notifyAll(); }
    }

    /** what a Termux refusal says: "external" when allow-external-apps is off, else "refused" */
    public static String refusalKind(String errmsg) { return errmsg != null && errmsg.contains("allow-external-apps") ? "external" : "refused"; }

    /** Deck.run's answers before a job starts */
    public static final String RUN_MISSING = "Termux is not installed\nexit 1", RUN_BUSY = "A command is already running\nexit 1";

    /** l: wait up to ms for the job to end; its output and "\nexit CODE", or "still running" */
    public String waitOut(long ms) {
        synchronized (lock) {
            long until = System.currentTimeMillis() + ms;
            try {
                while (!done && System.currentTimeMillis() < until) lock.wait(Math.min(500, until - System.currentTimeMillis()));
            } catch (InterruptedException e) { Thread.currentThread().interrupt(); /* The exception clears the interrupt flag; put it back so the caller can stop. https://docs.oracle.com/javase/tutorial/essential/concurrency/interrupt.html */ }
            if (!done) return "still running";
            return trim(out) + "\nexit " + code;
        }
    }

    /* ---------------------------------------------------------------- the words the page sees, kept from the old app */

    public static final String PERMISSION_OFF = "Termux blocked Parallel: the Termux command permission is off. Tap Allow on the prompt, then run this again.";
    public static final String ASLEEP = "Termux was asleep. Android blocked the command because Termux had no running process. Open Termux, leave it open for a second, then run this again.";
    public static final String MISSING = "Termux is not installed";

    /** cancelJob: the script that stops the job's process and its children (sent in the background) */
    public static final String KILL =
        "p=$(cat \"$HOME/.meridian/pid\" 2>/dev/null) || exit 0; case \"$p\" in ''|*[!0-9]*) exit 0;; esac; "
        + "line=$(tr '\\000' ' ' < \"/proc/$p/cmdline\" 2>/dev/null) || exit 0; case \"$line\" in *\"$HOME/.meridian/cmd.sh\"*) ;; *) exit 0;; esac; "
        + "queue=\"$p\"; desc=\"\"; while [ -n \"$queue\" ]; do set -- $queue; parent=$1; shift; queue=\"$*\"; "
        + "for d in /proc/[0-9]*; do pid=${d##*/}; [ \"$pid\" = \"$p\" ] && continue; pp=$(awk '/^PPid:/{print $2}' \"$d/status\" 2>/dev/null) || continue; "
        + "[ \"$pp\" = \"$parent\" ] || continue; case \" $desc \" in *\" $pid \"*) continue;; esac; desc=\"$desc $pid\"; queue=\"$queue $pid\"; done; done; "
        + "for child in $desc; do kill -TERM \"$child\" 2>/dev/null; done; kill -TERM \"$p\" 2>/dev/null; sleep 1; "
        + "for child in $desc; do kill -KILL \"$child\" 2>/dev/null; done; kill -KILL \"$p\" 2>/dev/null; exit 0";

    /** termuxCheck: the command whose answer proves the link */
    public static final String PING = "echo meridian-link-ok";

    /** openInTermux: the command in a visible Termux session, which waits for Enter at the end */
    public static String visible(String cmd) {
        return "mkdir -p \"$HOME/.meridian\"\nprintf -- %s " + quote(cmd == null ? "" : cmd) + " > \"$HOME/.meridian/open.sh\"\nbash \"$HOME/.meridian/open.sh\"; echo; echo '[Parallel] Command finished. Press Enter to close.'; read -r _";
    }

    /** TermuxResult's ping path: the link's state from Termux's answer (err != -1: refused before running) */
    public static String pingStatus(int err, String errmsg, String stdout) {
        if (err != -1) return refusalKind(errmsg);
        return stdout != null && stdout.contains("meridian-link-ok") ? "ok" : "refused";
    }

    /** E: what a ping status means for the saved link: TRUE link it, FALSE unlink it, null leave it */
    public static Boolean linkAfter(String status) { return "ok".equals(status) ? Boolean.TRUE : "external".equals(status) ? Boolean.FALSE : null; }

    /** E: the status the page is told ("external" is told as "setup") */
    public static String told(String status) { return "external".equals(status) ? "setup" : status; }

    /** M: the page call for a Termux notice */
    public static String notice(String status, String text) {
        return "window.meridianTermux&&window.meridianTermux(" + json(status == null ? "" : status) + "," + json(text == null ? "" : text) + ")";
    }

    /** t: the live reader of one connection. The first line must be the job's token; then each line is kept, the text cut
     *  to its last 23,968 characters past 24,000, and published at most every 250 ms and once at the end. */
    public final class Live {
        final StringBuilder sb = new StringBuilder(); boolean cut = false; long last = 0;
        public boolean first(String line) { if (line == null || !line.equals(token)) return false; started = true; return true; }
        public void line(String l, long now) {
            sb.append(l).append('\n');
            if (sb.length() > 0x5dc0) { sb.delete(0, sb.length() - 0x5da0); cut = true; }
            if (now - last >= 250) { live(sb, cut); last = now; }
        }
        public void end() { live(sb, cut); }
    }

    /** JSONObject.quote's output, so the page reads the same text as before */
    static String json(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            switch (ch) {
                case '"': b.append("\\\""); break;
                case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                case '\t': b.append("\\t"); break;
                case '\b': b.append("\\b"); break;
                case '\f': b.append("\\f"); break;
                case '/': if (i > 0 && s.charAt(i - 1) == '<') b.append("\\/"); else b.append(ch); break;
                default: if (ch < 0x20 || (ch >= '\u0080' && ch < ' ') || (ch >= ' ' && ch < '℀')) b.append(String.format(Locale.ROOT, "\\u%04x", (int) ch)); else b.append(ch);
            }
        }
        return b.append('"').toString();
    }

    /* ------------------------------------------------------------------ the one line that links Termux */

    /**
     * The family's one setup line (every app asks for it here, none keeps a copy): turns on allow-external-apps in
     * ~/.termux/termux.properties (replacing an old value, never adding a second line) and reloads Termux's settings.
     * A fresh Termux refuses commands from other apps until this has run once; Android lets no app set it for Termux.
     */
    public static final String BOND = "mkdir -p ~/.termux && grep -q '^allow-external-apps' ~/.termux/termux.properties 2>/dev/null"
        + " && sed -i 's/^allow-external-apps.*/allow-external-apps=true/' ~/.termux/termux.properties"
        + " || echo 'allow-external-apps=true' >> ~/.termux/termux.properties; termux-reload-settings";

    /**
     * The line the owner pastes into Termux: BOND, then Termux opens the app that asked again (back: its
     * "package/activity"), with meridian_linked, so that app checks the link by itself. A back that is not a plain
     * component name is left out (the line still links Termux, it only does not bring the app back).
     */
    public static String linkLine(String back) {
        if (back == null || !back.matches("[A-Za-z0-9_.]{1,120}/[A-Za-z0-9_.$]{1,160}")) return BOND;
        return BOND + "; am start -n " + back + " --ez meridian_linked true >/dev/null 2>&1";
    }
}
