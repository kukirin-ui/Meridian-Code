package meridian.hardware.profiles;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import meridian.engine.router.Router;
import org.junit.Test;

/** 3.0.00: Gaming's helper in Core. What is changed for a game, and that all of it comes back exactly. */
public final class GamePostureTest {
    @Test
    public void appliesAndRestoresExactly() {
        GamePosture g = new GamePosture();
        g.pkg = "com.mobile.legends"; g.dnd = "alarms"; g.gameMode = 3; g.fps = 60; g.downscale = 0.85; g.refresh = 60;
        String a = g.applyCmd();
        assertTrue(a.contains("cmd notification set_dnd alarms;"));
        assertTrue(a.contains("cmd game mode battery com.mobile.legends;"));
        assertTrue(a.contains("cmd game set --mode 3 --downscale 0.85 --fps 60 com.mobile.legends;"));
        assertTrue(a.contains("settings put system peak_refresh_rate 60.0;"));
        /* a cap with the mode untouched: Android keeps caps only in Performance or Battery, so Performance carries it */
        GamePosture c = new GamePosture(); c.pkg = "com.mobile.legends"; c.fps = 60;
        assertTrue(c.applyCmd().contains("cmd game mode performance com.mobile.legends;") && c.applyCmd().contains("cmd game set --mode 2 --fps 60"));
        /* a hostile package name never reaches the shell */
        g.pkg = "x; rm -rf /"; assertFalse(g.applyCmd().contains("rm -rf"));

        /* saved: peak 120, min unset, zen 2 (total silence) -> the same three back, the unset one deleted */
        String r = GamePosture.restoreCmd("com.mobile.legends", new String[] { "120.0", "null", "2" }, true, true);
        assertTrue(r.contains("cmd game reset com.mobile.legends; cmd game mode standard com.mobile.legends;"));
        assertTrue(r.contains("settings put system peak_refresh_rate 120.0;"));
        assertTrue(r.contains("settings delete system min_refresh_rate;"));
        assertTrue(r.contains("cmd notification set_dnd none;"));
        assertEquals("off", GamePosture.zenArg("0")); assertEquals("priority", GamePosture.zenArg("1"));
        assertEquals("none", GamePosture.zenArg("2")); assertEquals("alarms", GamePosture.zenArg("3"));
    }

    @Test
    public void modelsMoveAndStopAndAPausedModelHoldsEveryJob() {
        GamePosture g = new GamePosture();
        g.models = "pause"; g.effMask = "0F";
        String t = g.termuxEnter();
        assertTrue(t.startsWith(GamePosture.termuxLeave()));                 // a leftover posture is put back first
        assertTrue(t.contains("could not read model affinity before changing it")); // require a recoverable mask before changing affinity
        assertTrue(t.contains("taskset -pa 0f $p >/dev/null 2>&1 || exit 1")); // propagate affinity failures
        assertTrue(t.contains("kill -STOP $p || exit 1")); // propagate suspend failures
        assertTrue(t.contains("taskset -pa 0f $p"));
        assertTrue(t.contains("8081|8082) kill -STOP"));
        assertTrue(t.contains("[ \"$port\" = 8083 ] && continue"));          // reserved port is never touched
        assertTrue(t.contains("[ \"$port\" = 8087 ] && continue"));          // NullCloud standalone is never touched
        assertFalse(t.contains("renice"));                                   // could not be undone without root
        assertArrayEquals(new int[] { 8081, 8082 }, g.pausePorts());
        g.models = "full"; assertArrayEquals(new int[] { 8080, 8081, 8082 }, g.pausePorts());
        g.models = "keep"; assertEquals("", g.termuxEnter());
        String leave = GamePosture.termuxLeave();
        assertTrue(leave.startsWith("D=$HOME/.meridian\nif ")); // Java must emit a real shell line break
        assertTrue(leave.endsWith("fi\n"));
        assertFalse(leave.contains("\\n")); // never pass literal backslash-n text to bash
        assertTrue(leave.contains("kill -CONT"));
        assertTrue(leave.contains("llama-server|litert-server")); // both supported server binaries are resumed
        assertTrue(leave.contains("liveport")); // a reused PID on another model port is never modified
        assertTrue(leave.contains("= unchanged")); // no requested affinity change needs no synthetic restore mask
        assertTrue(leave.contains("while read p port was || [ -n \"$p$port$was\" ]; do")); // restore a final partial record too
        assertTrue(leave.contains("case \"$port\" in ''|*[!0-9]*) failed=1; continue;; esac")); // malformed port cannot discard recovery
        assertTrue(leave.contains("case \"$was\" in unchanged) ;; ''|*[!0-9a-fA-F]*) failed=1; continue;; esac")); // malformed affinity cannot be skipped
        assertTrue(leave.contains("[ -d \"/proc/$p\" ] || continue")); // vanished process needs no restore
        assertTrue(leave.contains("[ -r \"/proc/$p/cmdline\" ] || { failed=1; continue; }")); // live but unreadable process keeps recovery
        assertTrue(leave.contains("if [ \"$failed\" -eq 0 ]; then rm -f"));
        assertTrue(leave.contains("exit 1")); // failed restoration keeps posture.prev for a later retry

        /* paused: waits past the 10-minute limit; only cancel or deny end it */
        assertEquals(Router.Step.WAIT, Router.next(true, true, false, false, false, Router.MAX_WAIT_MS * 6));
        assertEquals(Router.Step.CANCELLED, Router.next(true, true, false, false, true, 0));
        assertEquals(Router.Step.DENIED, Router.next(true, true, false, true, false, 0));
        assertEquals(Router.Step.GO, Router.next(false, false, false, false, false, 0));
    }
}
