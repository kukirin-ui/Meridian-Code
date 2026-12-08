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
        assertEquals("137", Js.string(137.0)); assertEquals("0.1", Js.string(0.1)); assertEquals("1e-7", Js.string(1e-7)); assertEquals("0.000001", Js.string(1e-6));
        assertEquals("1e+21", Js.string(1e21)); assertEquals("123456789012345680000", Js.string(123456789012345678901.0)); assertEquals("-2.5", Js.string(-2.5));
        assertEquals("0.13", Js.fixed(0.125, 2)); assertEquals("-0.00", Js.fixed(-0.001, 2)); assertEquals("3.00", Js.fixed(3, 2));
        List<String> u = new ArrayList<>(); Js.units("😀", u); assertEquals(2, u.size());
    }

    @Test public void valuesAsJavaScriptReadThem() {
        assertEquals(16, Js.number(" 0x10 "), 0); assertEquals(1000, Js.number("1e3"), 0); assertEquals(0, Js.number(""), 0);
        assertTrue(Double.isNaN(Js.number("1d"))); assertTrue(Double.isNaN(Js.number("abc"))); assertEquals(7, Js.number(" 7\n"), 0);
        assertEquals("5", Js.string(5.0)); assertEquals("0.5", Js.string(0.5)); assertEquals("1e+21", Js.string(1e21));
        assertEquals("123456789012345680000", Js.string(123456789012345680000.0)); assertEquals("0.000001", Js.string(1e-6)); assertEquals("1e-7", Js.string(1e-7));
        assertEquals("1.5e-7", Js.string(1.5e-7)); assertEquals("true", Js.string(true));
        assertTrue(Js.truthy("0")); assertFalse(Js.truthy(0.0)); assertFalse(Js.truthy(Double.NaN)); assertFalse(Js.truthy(null)); assertFalse(Js.truthy(""));
        assertTrue(Js.finite("12")); assertTrue(Js.finite("")); assertFalse(Js.finite("x")); assertFalse(Js.finite(null));
        assertEquals("{\"a\":[1,\"é\\n\",true,null],\"b\":0.5}", Js.json(new java.util.LinkedHashMap<String, Object>(java.util.Map.of("a", java.util.Arrays.asList(1.0, "é\n", true, null)))) .replace("}", ",\"b\":0.5}"));
    }
}
