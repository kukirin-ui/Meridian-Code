package meridian.core.work;

import java.io.BufferedInputStream;
import java.io.Closeable;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.CharBuffer;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Core's end of the open line to Termux (native/wire is the other end, a small Rust program). Before it every command went
 * through an Android intent, Termux's service, two shells and a netcat, and that again for the next one; now that way is
 * gone once, to start the wire, and a command is a frame on a connection that is already there. Many commands share it.
 *
 * The rules of TermuxStream stay: only the connection that says this start's token counts, and a job's text is the output
 * with "exit N" as its last line, at most TermuxStream.CAP characters of it. A job asked apart() keeps its error output by
 * itself and has no such line, as Termux's own answer to a RUN_COMMAND has it.
 */
public final class TermuxWire implements Closeable {
    /** native/wire/src/frame.rs VERSION: another number is another wire, and it is not used */
    static final int VERSION = 1;
    private static final int MAX = 4 * 1024 * 1024;
    private static final int START = 1, STOP = 2, PING = 3, QUIT = 4, HOLD = 5, GO = 6, HELLO = 10, STARTED = 11, OUT = 12, ERR = 13, EXIT = 14, REFUSED = 15, PONG = 16;
    /** what is kept of an output that comes apart: what Termux itself gives back at most */
    private static final int APART = 100000;
    /** a line not heard for this long is asked before a job is trusted to it */
    private static final long QUIET_MS = 20000, PONG_MS = 3000;

    /**
     * The owner's rule (26 December): demanding work has the phone's four fastest cores, everything else the others. The line,
     * and so every command that comes over it, runs on the others; what is demanding (a model by its preset's CORES, a
     * build, a measurement) moves itself. A phone with fewer than six cores, or one that hides their clocks, keeps all of them.
     */
    static final String SAVING = "s=$(for c in /sys/devices/system/cpu/cpu[0-9]*; do echo \"$(cat $c/cpufreq/cpuinfo_max_freq 2>/dev/null) ${c##*cpu}\"; done"
        + " | awk 'NF==2' | sort -k1,1rn -k2,2rn | tail -n +5 | awk '{print $2}' | paste -sd, -); case \"$s\" in *,*) taskset -cp \"$s\" $$ >/dev/null 2>&1;; esac; ";

    /** a demanding job's first line: the four fastest cores (tools/build/cores.sh is the same rule for the phone's own build) */
    public static final String FAST = "s=$(for c in /sys/devices/system/cpu/cpu[0-9]*; do echo \"$(cat $c/cpufreq/cpuinfo_max_freq 2>/dev/null) ${c##*cpu}\"; done"
        + " | awk 'NF==2' | sort -k1,1rn -k2,2rn | awk '{ if (NR<=4) l=l (l?\",\":\"\") $2 } END { if (NR>=6) print l }'); [ -z \"$s\" ] || taskset -cp \"$s\" $$ >/dev/null 2>&1; unset s\n";
    /** a measurement's first line: every core, so that the setting it measures decides */
    static final String EVERY = "taskset -cp 0-$(($(ls -d /sys/devices/system/cpu/cpu[0-9]* | wc -l)-1)) $$ >/dev/null 2>&1\n";

    /** What bash runs in Termux to start the wire ($0 its file, $1 the port, $2 the token). When the file cannot run there,
     *  Core is told at once instead of waiting for a call that never comes. */
    public static final String BOOT = SAVING + "\"$0\" \"$1\" \"$2\" || printf '%s\\nno %s\\n' \"$2\" $? | " + TermuxStream.NC + " 127.0.0.1 \"$1\"";

    /** how many cores the kernel's list names ("0-5,9" is seven); 0 when there is no list in the text */
    public static int cores(String text) {
        int n = 0;
        for (String line : String.valueOf(text).split("\n")) {
            if (!line.trim().matches("\\d+(-\\d+)?(,\\d+(-\\d+)?)*")) continue;
            for (String p : line.trim().split(",")) { int d = p.indexOf('-'); n += d < 0 ? 1 : Integer.parseInt(p.substring(d + 1)) - Integer.parseInt(p.substring(0, d)) + 1; }
            return n;
        }
        return n;
    }

    public interface Starter { /** starts the wire in Termux; null when Termux took it, else why not */ String start(int port, String token); }

    /** Termux took the start, but nobody called: Termux was not opened yet, or Android stopped it. */
    public static final class Silent extends IOException {
        private static final long serialVersionUID = 1;
        Silent() { super("Termux did not start the job. Open Termux once, then try again."); }
    }
    /** Termux itself refused the start. */
    public static final class Refused extends IOException {
        private static final long serialVersionUID = 1;
        Refused(String why) { super(why); }
    }

    /** a job's end */
    public static final class Result {
        /** the exit code; 128 + the signal for a command a signal ended; -1 when it never ran */ public int code = -1;
        /** its output, trimmed as TermuxStream trims it, with "exit N" last */ public String text = "";
        /** apart(): the error output */ public String errText = "";
        /** why it did not run, or was not heard to its end; else "" */ public String err = "";
        public boolean stopped, late;
        /** what it cost: time, processor time, and the most memory one of its processes held */ public int wallMs, cpuMs, peakKb;
        /** the line was gone before the wire took the job: it did not run and may be sent again */ public boolean unsent;
    }

    private static final class Job {
        final StringBuilder out = new StringBuilder(), errs = new StringBuilder();
        final boolean apart; final int cap;
        final CharsetDecoder[] dec = { decoder(), decoder() };
        final byte[][] rest = { new byte[0], new byte[0] };
        final Result res = new Result();
        int pid; boolean changed, done, started;
        Job(boolean apart, int cap) { this.apart = apart; this.cap = cap; }
    }

    private final Socket so;
    private final InputStream in;
    private final OutputStream os;
    private final Map<Integer, Job> jobs = new ConcurrentHashMap<>();
    private final AtomicInteger seq = new AtomicInteger();
    private final Object pong = new Object();
    private final java.util.concurrent.ExecutorService orders = java.util.concurrent.Executors.newSingleThreadExecutor(r -> { Thread t = new Thread(r, "termux-orders"); t.setDaemon(true); return t; });
    private volatile long heard = System.nanoTime();
    private volatile boolean alive = true;
    /** the wire's process in Termux */ public final int pid;

    private TermuxWire(Socket so, InputStream in, int pid) throws IOException {
        this.so = so; this.in = in; this.os = so.getOutputStream(); this.pid = pid;
        Thread t = new Thread(this::listen, "termux-wire");
        t.setDaemon(true); t.start();
    }

    /** Starts a wire and waits for its call. Silent: Termux did not start it; Refused: Termux said no; any other IOException:
     *  Termux started it but it cannot run there, or it is another version. */
    public static TermuxWire open(Starter starter, int acceptMs) throws IOException {
        String token = TermuxStream.token();
        try (ServerSocket ss = new ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"))) {
            String no = starter.start(ss.getLocalPort(), token);
            if (no != null) throw new Refused(no);
            long end = System.nanoTime() + acceptMs * 1000000L;
            while (true) {
                long left = (end - System.nanoTime()) / 1000000L;
                if (left <= 0) throw new Silent();
                ss.setSoTimeout((int) left);
                Socket so;
                try { so = ss.accept(); } catch (SocketTimeoutException e) { throw new Silent(); }
                boolean kept = false;
                try {
                    so.setSoTimeout((int) Math.min(left, 5000)); so.setTcpNoDelay(true);
                    InputStream in = new BufferedInputStream(so.getInputStream(), 65536);
                    boolean ours;
                    try { ours = says(in, token); } catch (IOException e) { ours = false; }
                    if (!ours) continue;                          // somebody else on this phone: not the wire, keep waiting
                    in.mark(4);
                    if (in.read() == 'n' && in.read() == 'o') throw new IOException("the wire cannot run in Termux (" + line(in).trim() + ")");
                    in.reset();
                    Frame h = read(in);
                    ByteBuffer b = h == null ? null : h.body();
                    if (b == null || h.kind != HELLO || b.remaining() < 8 || b.getInt() != VERSION) throw new IOException("the wire in Termux is another version");
                    so.setSoTimeout(0);
                    TermuxWire w = new TermuxWire(so, in, b.getInt());
                    kept = true;
                    return w;
                } finally { if (!kept) shut(so); }
            }
        }
    }

    /** true when the first line is the token; nothing after it is read */
    private static boolean says(InputStream in, String token) throws IOException {
        for (int i = 0; i < token.length(); i++) if (in.read() != token.charAt(i)) return false;
        return in.read() == '\n';
    }
    private static String line(InputStream in) throws IOException {
        StringBuilder b = new StringBuilder();
        for (int c; b.length() < 80 && (c = in.read()) > 0 && c != '\n'; ) b.append((char) c);
        return b.toString();
    }

    public boolean alive() { return alive; }
    /** commands running on it now */
    public int busy() { return jobs.size(); }

    /** True when the wire answers. A line used a moment ago is believed; an older one is asked, because Android may have
     *  stopped Termux in between without a word. */
    public boolean ready() {
        if (!alive) return false;
        long at = heard;
        if ((System.nanoTime() - at) / 1000000L < QUIET_MS) return true;
        synchronized (pong) {
            try {
                send(PING, 0, new byte[0]);
                long end = System.nanoTime() + PONG_MS * 1000000L;
                while (alive && heard == at) {
                    long left = (end - System.nanoTime()) / 1000000L;
                    if (left <= 0) { close(); return false; }
                    pong.wait(left);
                }
            } catch (IOException e) { close(); return false; }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); return false; }
        }
        return alive;
    }

    /** Runs one bash script to its end, on the calling thread. listener: the wire's number of the job for stop() (as its
     *  pid), and its output while it runs: the first piece at once, then at most every gapMs. limitMs 0: no limit. */
    public Result run(String script, int limitMs, int gapMs, TermuxStream.Listener l) throws InterruptedException {
        return run(script, limitMs, gapMs, l, false, TermuxStream.CAP);
    }

    /** one script whose output Core reads itself: up to TermuxStream.WHOLE characters of it are kept, not only its end */
    public Result whole(String script) throws InterruptedException { return run(script, 0, Integer.MAX_VALUE, null, false, TermuxStream.WHOLE); }

    /** one script whose output and error output come back apart, whole, when it ends; l hears only the number for stop() */
    public Result apart(String script, TermuxStream.Listener l) throws InterruptedException { return run(script, 0, Integer.MAX_VALUE, l, true, APART); }

    /** Hands a script over and does not wait: false when the line is not known to be good right now (nothing was sent). */
    public boolean tell(String script) {
        if (!alive || (System.nanoTime() - heard) / 1000000L >= QUIET_MS || tooLong(script)) return false;
        try { send(START, seq.incrementAndGet() & 0x7fffffff, order(script, 0, true)); return true; } catch (IOException e) { return false; }
    }

    private Result run(String script, int limitMs, int gapMs, TermuxStream.Listener l, boolean apart, int cap) throws InterruptedException {
        if (tooLong(script)) { Result r = new Result(); r.err = "The command is longer than 4 MB, so it was not sent."; r.code = 1; return r; }
        final int id = seq.incrementAndGet() & 0x7fffffff;
        final Job j = new Job(apart, cap);
        jobs.put(id, j);
        try {
            try { send(START, id, order(script, limitMs, !apart)); }
            catch (IOException e) { j.res.err = "The line to Termux is closed."; j.res.unsent = true; return j.res; }
            boolean told = false; long last = 0;
            while (true) {
                String now = null; boolean done;
                synchronized (j) {
                    while (!j.done && !(j.started && !told) && !(!apart && j.changed && due(last, gapMs))) j.wait(!apart && j.changed ? Math.max(1, gapMs - (System.nanoTime() - last) / 1000000L) : 0);
                    done = j.done;
                    if (!done && !apart && j.changed && due(last, gapMs)) { now = TermuxStream.tail(j.out, j.cap); j.changed = false; last = System.nanoTime(); }
                }
                if (l != null && !told && j.started) l.pid(id);
                if (j.started) told = true;
                if (done) return j.res;
                if (l != null && now != null) l.text(now);
            }
        } finally { jobs.remove(id); }
    }
    /** the other end takes no longer frame: it would close the line, and with it every job that runs */
    static boolean tooLong(String script) { return script.length() > MAX / 4 && script.getBytes(StandardCharsets.UTF_8).length > MAX - 4096; }
    private static boolean due(long last, int gapMs) { return last == 0 || System.nanoTime() - last >= gapMs * 1000000L; }

    /** Ends a running command with everything it started (its run() returns with stopped set). It does not wait for the line,
     *  and nothing is written on the calling thread: Android ends an app that uses the network on its main thread, and
     *  that is where the service hears a cancel. */
    public void stop(int id) { later(STOP, id); }

    /** A running command stands still with everything it started (on), or goes on where it was; false when the line is gone.
     *  Its time limit stands still with it, and a wire that loses Core lets it go on by itself. As stop(), from any thread. */
    public boolean hold(int id, boolean on) {
        return later(on ? HOLD : GO, id);
    }

    /** Lets the wire go: it leaves Termux as soon as what runs there has ended. */
    @Override public void close() {
        if (alive) { try { send(QUIT, 0, new byte[0]); } catch (IOException e) { /* it is gone already, which is what close wants */ } }
        gone();
    }

    /* ---------------------------------------------------------------- the line itself */
    private static final class Frame {
        final int kind, job; final byte[] b;
        Frame(int kind, int job, byte[] b) { this.kind = kind; this.job = job; this.b = b; }
        ByteBuffer body() { return ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN); }
    }

    /** short orders in their order, written by a thread of their own; false when the line is gone */
    private boolean later(int kind, int job) {
        if (!alive) return false;
        try { orders.execute(() -> { try { send(kind, job, new byte[0]); } catch (IOException e) { close(); } }); return true; }
        catch (java.util.concurrent.RejectedExecutionException e) { return false; }   /* gone() came first */
    }

    private void send(int kind, int job, byte[] body) throws IOException {
        ByteBuffer f = ByteBuffer.allocate(9 + body.length).order(ByteOrder.LITTLE_ENDIAN);
        f.putInt(5 + body.length).put((byte) kind).putInt(job).put(body);
        synchronized (os) {
            if (!alive) throw new IOException("closed");
            os.write(f.array()); os.flush();
        }
    }

    /** the order for one bash script (native/wire frame.rs Order); no folder: the wire's own, Termux's home */
    private static byte[] order(String script, int limitMs, boolean merge) {
        byte[][] a = bytes("bash", "-c", script), e = bytes("DEBIAN_FRONTEND=noninteractive", "DEBCONF_NONINTERACTIVE_SEEN=true");
        int n = 1 + 4 + 2 + 2 + 4;
        for (byte[][] l : new byte[][][] { a, e }) for (byte[] x : l) n += 4 + x.length;
        ByteBuffer o = ByteBuffer.allocate(n).order(ByteOrder.LITTLE_ENDIAN);
        o.put((byte) (merge ? 1 : 0)).putInt(limitMs);
        for (byte[][] l : new byte[][][] { a, e }) { o.putShort((short) l.length); for (byte[] x : l) o.putInt(x.length).put(x); }
        o.putInt(0);
        return o.array();
    }
    private static byte[][] bytes(String... t) {
        byte[][] b = new byte[t.length][];
        for (int i = 0; i < t.length; i++) b[i] = t[i].getBytes(StandardCharsets.UTF_8);
        return b;
    }

    private static Frame read(InputStream in) throws IOException {
        byte[] n = new byte[4];
        int first = in.read();
        if (first < 0) return null;
        n[0] = (byte) first; full(in, n, 1);
        int len = ByteBuffer.wrap(n).order(ByteOrder.LITTLE_ENDIAN).getInt();
        if (len < 5 || len > MAX) throw new IOException("a frame of an impossible length");
        byte[] h = new byte[5]; full(in, h, 0);
        byte[] b = new byte[len - 5]; full(in, b, 0);
        return new Frame(h[0], ByteBuffer.wrap(h, 1, 4).order(ByteOrder.LITTLE_ENDIAN).getInt(), b);
    }
    private static void full(InputStream in, byte[] b, int at) throws IOException {
        while (at < b.length) { int k = in.read(b, at, b.length - at); if (k < 0) throw new EOFException(); at += k; }
    }

    private void listen() {
        try {
            for (Frame f; (f = read(in)) != null; ) {
                heard = System.nanoTime();
                if (f.kind == PONG) { synchronized (pong) { pong.notifyAll(); } continue; }
                Job j = jobs.get(f.job);
                if (j != null) take(j, f);
            }
        } catch (IOException | RuntimeException e) { /* the line ended, or what came is no frame: either way it is over, and gone() tells every job */ }
        gone();
    }

    private static void take(Job j, Frame f) {
        synchronized (j) {
            ByteBuffer b = f.body();
            switch (f.kind) {
                case STARTED: j.started = true; j.pid = b.getInt(); break;
                case OUT: case ERR: add(j, f.kind - OUT, f.b, false); break;
                case EXIT:
                    add(j, 0, new byte[0], true); add(j, 1, new byte[0], true);
                    Result r = j.res;
                    r.code = b.getInt(); int why = b.get(); r.stopped = why == 1; r.late = why == 2;
                    r.wallMs = b.getInt(); r.cpuMs = b.getInt(); r.peakKb = b.getInt();
                    if (j.apart) { r.text = j.out.toString(); r.errText = j.errs.toString(); }
                    else { j.out.append("\nexit ").append(r.code).append('\n'); r.text = TermuxStream.tail(j.out, j.cap); }
                    j.done = true; break;
                case REFUSED: j.res.err = "Termux could not start it: " + new String(f.b, StandardCharsets.UTF_8); j.done = true; break;
                default: return;
            }
            j.notifyAll();
        }
    }

    /** output as text; a letter cut in two by the end of a frame waits for its other half */
    private static void add(Job j, int which, byte[] more, boolean end) {
        byte[] r = j.rest[which], all = new byte[r.length + more.length];
        System.arraycopy(r, 0, all, 0, r.length); System.arraycopy(more, 0, all, r.length, more.length);
        if (all.length == 0) return;
        ByteBuffer from = ByteBuffer.wrap(all);
        CharBuffer to = CharBuffer.allocate(all.length + 1);
        j.dec[which].decode(from, to, end);
        j.rest[which] = new byte[from.remaining()]; from.get(j.rest[which]);
        to.flip();
        if (!to.hasRemaining()) return;
        StringBuilder t = j.apart && which == 1 ? j.errs : j.out; int cap = j.cap;
        t.append(to);
        if (t.length() > cap * 2) t.delete(0, t.length() - cap - 1);   // one over: the text says it was trimmed
        j.changed = true;
    }
    private static CharsetDecoder decoder() {
        return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPLACE).onUnmappableCharacter(CodingErrorAction.REPLACE);
    }

    private void gone() {
        alive = false; shut(so); orders.shutdown();
        synchronized (pong) { pong.notifyAll(); }
        for (Job j : jobs.values()) synchronized (j) {
            if (j.done) continue;
            j.res.unsent = !j.started;
            j.res.text = TermuxStream.tail(j.out, j.cap);
            j.res.err = j.started ? "The line to Termux ended while this ran. Android may have stopped Termux; open it, then try again." : "The line to Termux is closed.";
            j.done = true; j.notifyAll();
        }
    }
    private static void shut(Socket s) { try { s.close(); } catch (IOException e) { /* a socket that cannot be closed is already gone */ } }
}
