package meridian.core.work;

import static org.junit.Assert.assertEquals;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import org.junit.Test;

/** When Core's work service ends: every job still in line and every job still running is answered, each once. */
public class WorkJobTest {
    static List<String> keys(List<String[]> l) { List<String> o = new ArrayList<>(); for (String[] j : l) o.add(j[0] + "|" + j[1]); return o; }

    @Test public void waitingAndRunningJobsAreAnsweredOnce() {
        List<Runnable> notRun = Arrays.asList(new WorkJob("chat", "7", () -> { }), () -> { }, new WorkJob("gaming", "a:b", () -> { }));
        List<String> got = keys(WorkJob.leftovers(notRun, new LinkedHashSet<>(Arrays.asList("chat:7", "parallel:3"))));
        assertEquals(Arrays.asList("chat|7", "gaming|a:b", "parallel|3"), got);
    }

    @Test public void nothingLeftIsNothingToAnswer() {
        assertEquals(0, WorkJob.leftovers(new ArrayList<>(), new LinkedHashSet<>()).size());
    }

    @Test public void aJobRunsItsWork() {
        int[] ran = { 0 };
        new WorkJob("core", "1", () -> ran[0]++).run();
        assertEquals(1, ran[0]);
        assertEquals("core:1", WorkJob.key("core", "1"));
    }
}
