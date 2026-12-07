package meridian.kernel.jscompat;

import static org.junit.Assert.*;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class JsTest {
    @Test public void asJavaScriptDoesIt() {
        assertEquals(1.0, Js.toFixed(1.005, 2), 0);           /* 1.005 is 1.00499999... in binary: JavaScript says "1.00" */
        assertEquals(0.13, Js.toFixed(0.125, 2), 0);          /* exactly half: up */
        assertEquals(-0.13, Js.toFixed(-0.125, 2), 0);        /* and away from zero below it */
        assertEquals(Arrays.asList("2", "10", "b", "a", "01"), Js.keyOrder(Arrays.asList("b", "10", "a", "2", "01")));
        assertEquals("x y", Js.trim(" ﻿ x y  "));
        assertTrue(Js.re("\\bcat\\b").matcher("écat").find());     /* é is not a word character in JavaScript */
        assertFalse(Js.re("\\bcat\\b").matcher("bobcat").find());
        List<String> u = new ArrayList<>(); Js.units("😀", u); assertEquals(2, u.size());
    }
}
