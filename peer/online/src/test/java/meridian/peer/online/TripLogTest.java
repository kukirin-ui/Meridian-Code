package meridian.peer.online;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.Test;

/** The owner asked (26 December) whether memory and ADB are measured while the agent goes through the phone. */
public class TripLogTest {
    private static TripLog.Reading r(long free, double c, boolean helper, double held) { TripLog.Reading r = new TripLog.Reading(); r.freeMb = free; r.batteryC = c; r.batteryPct = 40; r.thermal = held > 0.2 ? 2 : 0; r.helper = helper; r.held = held; r.clocks = "cpu9 1920/3801 MHz"; return r; }

    @Test public void itSaysWhatChangedWhileTheAgentWorked() {
        TripLog l = new TripLog(); assertEquals("Nothing was measured yet.", l.text(10));
        l.read(0, r(3000, 33.0, true, 0)); l.read(5000, r(1500, 36.5, false, 0.49)); l.read(10000, r(2500, 35.0, true, 0.1));
        Map<String, Object> tap = new LinkedHashMap<>(); tap.put("do", "tap"); tap.put("x", 219.0); l.step(6000, "phone_touch", tap, 320, true, "");
        Map<String, Object> run = new LinkedHashMap<>(); run.put("command", "echo secret"); l.step(7000, "run_command", run, 60000, false, "Termux did not\nfinish");
        String t = l.text(200);
        assertTrue(t, t.contains("3 readings, 2 steps, 1 failed")); assertTrue(t, t.contains("Free memory: 1500 to 3000 MB"));
        assertTrue(t, t.contains("33.0 °C at first, 35.0 °C now, 36.5 °C at most")); assertTrue(t, t.contains("held down by 49% at most"));
        assertTrue(t, t.contains("went off 1 time; on now")); assertTrue(t, t.contains("STEP   phone_touch do=tap x=219 | 320 ms")); assertTrue(t, t.contains("FAILED: Termux did not finish"));
        assertFalse("what was typed or run is not kept", t.contains("secret")); assertTrue(t.indexOf("60000 ms") < t.indexOf("320 ms"));
    }
    @Test public void coresPageGetsTheSumsAndTheNewestStepsFirst() {
        TripLog l = new TripLog(); assertFalse("what was not read is left out", l.data().containsKey("hotMost"));
        l.read(0, r(3000, 33.0, true, 0)); l.read(5000, r(1500, 36.5, true, 0.49));
        Map<String, Object> run = new LinkedHashMap<>(); run.put("command", "echo secret"); l.step(6000, 1000, "Claude", "run_command", run, 60, false, "no"); l.step(7000, 2000, "Claude", "app_list", new LinkedHashMap<>(), 5, true, "");
        Map<String, Object> d = l.data(); java.util.List<?> s = (java.util.List<?>) d.get("list");
        assertEquals(2.0, d.get("steps")); assertEquals(1.0, d.get("failed")); assertEquals(1500.0, d.get("memLow")); assertEquals(36.5, d.get("hotMost")); assertEquals(7000.0, d.get("ms"));
        assertEquals("app_list", ((Map<?, ?>) s.get(0)).get("tool")); assertEquals("", ((Map<?, ?>) s.get(0)).get("what")); assertEquals("Claude", ((Map<?, ?>) s.get(1)).get("who")); assertEquals("no", ((Map<?, ?>) s.get(1)).get("why"));
        assertFalse("what was run is not kept", d.toString().contains("secret"));
        for (int i = 0; i < 300; i++) l.step(8000 + i, 3000, "Claude", "app_list", new LinkedHashMap<>(), 5, true, ""); assertEquals(TripLog.SHOWN, ((java.util.List<?>) l.data().get("list")).size()); assertEquals(302.0, l.data().get("steps"));
    }
    @Test public void aLongTripKeepsItsSums() {
        TripLog l = new TripLog(); l.read(0, r(500, 50, true, 0)); for (int i = 1; i < TripLog.MOST + 50; i++) l.read(i * 5000L, r(3000, 34, true, 0));
        String t = l.text(5); assertTrue(t, t.contains("Free memory: 500 to 3000 MB")); assertTrue(t, t.contains("50.0 °C at most")); assertTrue(t, t.contains((TripLog.MOST + 45) + " older lines left out"));
    }
}
