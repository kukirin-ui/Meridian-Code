package meridian.library.vectors;

import static org.junit.Assert.*;
import java.util.Base64;
import java.util.List;
import org.junit.Test;

public class VectorsTest {
    private static String row(String id, float scale, byte... v) { return id + "\t" + scale + "\t" + Base64.getEncoder().encodeToString(v); }

    @Test public void theClosestFixCardsFirst() {
        String store = "{\"model\":\"e5\",\"dim\":3,\"n\":3,\"pack\":\"2026-11-18\"}\n"
            + row("a", 1f / 100, (byte) 100, (byte) 0, (byte) 0) + "\n" + row("b", 1f / 100, (byte) 71, (byte) 71, (byte) 0) + "\n" + row("m", 1f / 100, (byte) 100, (byte) 0, (byte) 0) + "\n";
        Vectors v = new Vectors(store);
        List<Vectors.Near> r = v.nearest(new double[] { 2, 0, 0 }, 0, id -> !id.equals("m"));
        assertEquals(2, r.size());
        assertEquals("a", r.get(0).id); assertEquals(1, r.get(0).cosine, 1e-6);
        assertEquals("b", r.get(1).id); assertEquals(0.71, r.get(1).cosine, 1e-6);
        assertTrue(v.nearest(new double[] { 0, 0, 1 }, 0, id -> true).isEmpty());          /* under 0.55: nothing */
        assertTrue(v.nearest(new double[] { 1, 0 }, 0, id -> true).isEmpty());             /* wrong size: nothing */
    }

    @Test public void aDamagedStoreIsRefused() {
        String h = "{\"model\":\"e5\",\"dim\":3,\"n\":1,\"pack\":\"p\"}\n";
        for (String bad : new String[] { h, h + "a\t0\tAAAA\n", h + "a\t1\tAAA=\n", h + "a\t1\t!!!!\n", "{\"dim\":3,\"n\":1,\"pack\":\"p\"}\na\t1\tAAAA\n" })
            try { new Vectors(bad); fail(bad); } catch (IllegalArgumentException e) { }
        assertEquals(1, new Vectors(h + "a\t1\tAAAA\n").n);
    }
}
