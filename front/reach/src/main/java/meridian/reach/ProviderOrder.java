package meridian.reach;

/**
 * Core's provider, then the stand-in. Each has its own deadline and its own thread.
 * An answer, including a refusal, stops the search. A hang, a null or a throw does not.
 */
public final class ProviderOrder {
    public static final long EACH_MS = 400L;

    public interface Call { Answer ask(); }

    public static final class Answer {
        public final boolean answered;
        public final String err, value, which;
        public Answer(boolean answered, String err, String value, String which) {
            this.answered = answered; this.err = err; this.value = value; this.which = which;
        }
        public static Answer none() { return new Answer(false, null, null, ""); }
        public Answer named(String which) { return new Answer(answered, err, value, which); }
    }

    private ProviderOrder() { }

    public static Answer choose(Call core, Call standby, long eachMs) {
        Answer first = within(core, eachMs);
        if (first.answered) return first.named("core");
        Answer second = within(standby, eachMs);
        return second.named("standby");
    }

    /** The call's thread is a daemon. A hang past the deadline is "did not answer", not a wait. */
    public static Answer within(final Call call, long deadlineMs) {
        final Answer[] box = new Answer[1];
        Thread t = new Thread(new Runnable() {
            public void run() {
                try { box[0] = call.ask(); }
                catch (Throwable ignored) { box[0] = Answer.none(); }
            }
        }, "reach-provider");
        t.setDaemon(true);
        t.start();
        try { t.join(deadlineMs); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        return box[0] == null ? Answer.none() : box[0];
    }
}
