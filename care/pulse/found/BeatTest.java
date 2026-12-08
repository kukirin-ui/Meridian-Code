// found: clean-meridian@499baaa apps/core/android/core/src/test/java/com/meridian/core/mind/BeatTest.java, whole file (lines 1-71)
package com.meridian.core.mind;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

/** 3.0.32 the pulse: what a beat means for a node's cadence (Beat.judge) and what Health says about it (Maintenance.beatFindings). */
public class BeatTest {
    static final long H = 3_600_000L, DAY = 24 * H;

    static JSONObject beat(long at, boolean ok) throws Exception { return new JSONObject().put("id", "x").put("at", at).put("ok", ok); }

    @Test public void cadenceNodes() throws Exception {
        long now = 100 * DAY;
        assertEquals("OK", Beat.judge("daily", 1440, beat(now - 20 * H, true), now, 30 * DAY));
        assertEquals("LATE", Beat.judge("daily", 1440, beat(now - 40 * H, true), now, 30 * DAY));
        assertEquals("not late when the phone was off for most of it", "OK", Beat.judge("daily", 1440, beat(now - 40 * H, true), now, 10 * H));
        assertEquals("NEVER", Beat.judge("daily", 1440, null, now, 30 * DAY));
        assertEquals("a fresh start is not NEVER", "IDLE", Beat.judge("daily", 1440, null, now, 2 * H));
        assertEquals("FAILING", Beat.judge("weekly", 10080, beat(now - H, false), now, 30 * DAY));
        assertEquals("OFF", Beat.judge("daily", 1440, beat(now - 90 * DAY, true).put("off", true), now, 30 * DAY));
    }

    @Test public void nodesWithoutCadenceAreNeverLate() throws Exception {
        long now = 100 * DAY;
        assertEquals("IDLE", Beat.judge("on-demand", 0, null, now, 30 * DAY));
        assertEquals("OK", Beat.judge("on-demand", 0, beat(now - 60 * DAY, true), now, 30 * DAY));
        assertEquals("OK", Beat.judge("core-open", 5, beat(now - 9 * DAY, true), now, 30 * DAY));
        assertEquals("FAILING", Beat.judge("on-demand", 0, beat(now - 9 * DAY, false), now, 30 * DAY));
        assertEquals("DORMANT", Beat.judge("dormant", 0, beat(now, true), now, 30 * DAY));
    }

    @Test public void healthSaysItOnceWithTheRealRepair() throws Exception {
        long now = 100 * DAY;
        JSONObject late = new JSONObject().put("id", "core.caretaker").put("name", "Caretaker").put("state", "LATE").put("repair", "care").put("manual", "upkeep")
            .put("say", Beat.sentence("LATE", "Caretaker", 1440, beat(now - 50 * H, true), now));
        java.util.List<Maintenance.Finding> f = Maintenance.beatFindings(late, new java.util.HashSet<String>());
        assertEquals(1, f.size());
        assertEquals("beat:core.caretaker", f.get(0).id);
        assertEquals(1, f.get(0).level);
        assertTrue(f.get(0).title, f.get(0).title.startsWith("Caretaker has not run for 50 h"));
        assertTrue("its repair is the real one", f.get(0).fix != null);
        assertEquals("not said twice when the repair has its own finding", 0,
            Maintenance.beatFindings(late, new java.util.HashSet<String>(java.util.Arrays.asList("care"))).size());
        JSONObject failing = new JSONObject().put("id", "core.learndaily").put("name", "Daily learning").put("state", "FAILING").put("repair", "").put("manual", "m")
            .put("say", Beat.sentence("FAILING", "Daily learning", 1440, beat(now, false).put("err", "disk full"), now));
        Maintenance.Finding g = Maintenance.beatFindings(failing, new java.util.HashSet<String>()).get(0);
        assertEquals(2, g.level);
        assertEquals("Daily learning failed: disk full.", g.title);
        assertTrue("no repair: Aurora answers", g.fix == null && g.where.contains("Aurora"));
        assertEquals("OK says nothing", 0, Maintenance.beatFindings(new JSONObject().put("id", "a").put("state", "OK").put("say", JSONObject.NULL), new java.util.HashSet<String>()).size());
    }

    @Test public void theRepairsScoreFromTheLedger() throws Exception {
        java.util.List<JSONObject> rows = new java.util.ArrayList<>();
        for (String d : new String[] { "PASS", "PASS", "FAIL", "UNRESOLVED", "UNRESOLVED", "BLOCKED", "INFRASTRUCTURE_ERROR" })
            rows.add(new JSONObject().put("event", "maint.repair").put("decision", d));
        rows.add(new JSONObject().put("event", "maint.verify").put("decision", "PASS"));
        JSONObject s = Maintenance.repairScore(rows);
        assertEquals(3, s.getInt("worked"));
        assertEquals(1, s.getInt("failed"));
        assertEquals("one UNRESOLVED was confirmed later, one is still open", 1, s.getInt("open"));
        assertEquals(1, s.getInt("blocked"));
        assertEquals(1, s.getInt("broken"));
        assertEquals("worked of the ones that ran: 3 of 5", 60, s.getInt("rate"));
        assertTrue("no repairs, no rate", Maintenance.repairScore(new java.util.ArrayList<JSONObject>()).isNull("rate"));
    }
}
