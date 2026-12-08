package meridian.agent.turn;

import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Waiting for Parallel's answer to a run_on_parallel request, written in Java from the old shell's smali
 * (agent/ParallelReply's WAITING, register, await, cancelAll; Slot; Result). The receiver that delivers it is
 * com.meridian.shell.agent.ParallelReply in src/android (the manifest's name).
 */
public final class ParallelWait {
    private ParallelWait() { }

    public static final class Result {
        public final int exit; public final String output, command;
        public Result(int exit, String output, String command) { this.exit = exit; this.output = output; this.command = command; }
    }

    static final class Slot { final CountDownLatch done = new CountDownLatch(1); volatile Result result; volatile boolean cancelled; }

    private static final ConcurrentHashMap<String, Slot> WAITING = new ConcurrentHashMap<>();

    public static void register(String id) { WAITING.put(id, new Slot()); }

    /** the answer, or null when none came in time, the wait was cancelled or nothing was registered */
    public static Result await(String id, long ms) {
        Slot s = WAITING.get(id);
        if (s == null) return null;
        try { s.done.await(ms, TimeUnit.MILLISECONDS); WAITING.remove(id); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); WAITING.remove(id); }
        return s.cancelled ? null : s.result;
    }

    /** Stop: every waiting request ends with no answer */
    public static void cancelAll() { for (Slot s : WAITING.values()) { s.cancelled = true; s.done.countDown(); } }

    /** the receiver: Parallel's answer for this request */
    public static void deliver(String id, int exit, String output, String command) {
        Slot s = id == null ? null : WAITING.get(id);
        if (s == null) return;
        s.result = new Result(exit, output == null ? "" : output, command == null ? "" : command);
        s.done.countDown();
    }
}
