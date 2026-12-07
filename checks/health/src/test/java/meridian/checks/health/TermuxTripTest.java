package meridian.checks.health;

import static org.junit.Assert.*;

import java.io.ByteArrayOutputStream;
import java.util.List;
import org.junit.Test;

public class TermuxTripTest {
    @Test public void theScriptRunsAndItsAnswerIsRecognized() throws Exception {
        String nonce = "a1b2c3d4";
        Process p = new ProcessBuilder("sh", "-c", TermuxTrip.script(nonce)).redirectErrorStream(true).start();
        ByteArrayOutputStream out = new ByteArrayOutputStream(); p.getInputStream().transferTo(out);
        int code = p.waitFor();
        SelfCheck.Trip t = TermuxTrip.judge(nonce, out.toString("UTF-8"), code, 40);
        assertTrue(t.out, t.ok);
    }

    @Test public void anotherTripsAnswerAFailureOrSilenceIsNotOk() {
        assertFalse("another trip's word", TermuxTrip.judge("aaaaaa11", "MERIDIAN_TRIP bbbbbb22 10123\n", 0, 50).ok);
        assertFalse("the shell failed", TermuxTrip.judge("aaaaaa11", "MERIDIAN_TRIP aaaaaa11 10123\n", 1, 50).ok);
        SelfCheck.Trip lost = TermuxTrip.judge("aaaaaa11", null, -1, 30_001);
        assertFalse(lost.ok);
        SelfCheck.Facts f = SelfCheckTest.healthy(); f.trip = lost;
        List<SelfCheck.Finding> out = SelfCheck.look(f);
        assertEquals(1, out.size());
        assertEquals("termux", out.get(0).id);
        assertTrue(out.get(0).why, out.get(0).why.contains("Termux ended the job without a result"));
    }

    @Test(expected = IllegalArgumentException.class) public void theNonceCannotCarryShell() { TermuxTrip.script("x; rm -rf ~"); }
}
