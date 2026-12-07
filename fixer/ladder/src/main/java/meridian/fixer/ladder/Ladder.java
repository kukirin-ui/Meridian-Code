package meridian.fixer.ladder;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * The rungs in order, smallest first, and walking them. Nothing runs by itself: the next rung is offered, the owner runs
 * it, its verification decides. A verified rung ends the walk; a failed verification stops the walk and sends the case
 * back to diagnosis (the evidence changed), it never jumps on to a stronger rung by itself.
 */
public final class Ladder {
    public enum State { OFFERED, VERIFIED, BACK_TO_DIAGNOSIS, EXHAUSTED }

    private final List<Fix> rungs;
    private int at = 0;
    private State state;

    public Ladder(List<Fix> proposed) {
        this.rungs = Collections.unmodifiableList(order(proposed));
        this.state = rungs.isEmpty() ? State.EXHAUSTED : State.OFFERED;
    }

    /** the same command twice, or one rung whose command lines are contained in another's, is one rung (the longer kept) */
    static List<Fix> order(List<Fix> proposed) {
        List<Fix> list = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (Fix f : proposed) if (f != null && seen.add(f.cmd.isEmpty() ? "title:" + f.title : f.cmd)) list.add(f);
        for (int i = list.size() - 1; i >= 0; i--) {
            List<String> a = lines(list.get(i).cmd);
            if (a.isEmpty()) continue;
            for (int j = 0; j < i; j++) {
                List<String> b = lines(list.get(j).cmd);
                if (b.isEmpty()) continue;
                if (b.containsAll(a) || a.containsAll(b)) {
                    if (a.size() > b.size()) list.set(j, list.get(i));
                    list.remove(i);
                    break;
                }
            }
        }
        list.sort((x, y) -> x.level.ordinal() - y.level.ordinal());   /* stable */
        return list;
    }
    private static List<String> lines(String cmd) {
        List<String> out = new ArrayList<>();
        for (String l : Arrays.asList(cmd.split("\\r?\\n"))) if (!l.trim().isEmpty()) out.add(l.trim());
        return out;
    }

    public List<Fix> rungs() { return rungs; }
    public State state() { return state; }
    /** the rung offered now, or null when the walk ended */
    public Fix current() { return state == State.OFFERED ? rungs.get(at) : null; }

    /** the owner ran the current rung; its verification passed or failed */
    public State verified(boolean passed) {
        if (state != State.OFFERED) throw new IllegalStateException("no rung is offered: " + state);
        state = passed ? State.VERIFIED : State.BACK_TO_DIAGNOSIS;
        return state;
    }
    /** the owner skips the current rung without running it (it does not fit): the next one is offered */
    public State skip() {
        if (state != State.OFFERED) throw new IllegalStateException("no rung is offered: " + state);
        at++;
        if (at >= rungs.size()) state = State.EXHAUSTED;
        return state;
    }
}
