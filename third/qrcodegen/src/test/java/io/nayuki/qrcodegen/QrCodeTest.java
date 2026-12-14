package io.nayuki.qrcodegen;

import static org.junit.Assert.*;

import org.junit.Test;

/** The vendored QR code generator (Nayuki, MIT): what Core's pairing screen shows must be a valid code of the right size. */
public final class QrCodeTest {
    @Test public void aShortTextIsVersionOneWithItsFinderPatterns() {
        QrCode q = QrCode.encodeText("Hello, world!", QrCode.Ecc.MEDIUM);
        assertEquals(1, q.version);
        assertEquals(21, q.size);
        /* the three finder patterns: a dark 7x7 ring with a dark 3x3 centre, a light ring between */
        for (int[] o : new int[][] { { 0, 0 }, { q.size - 7, 0 }, { 0, q.size - 7 } }) {
            for (int i = 0; i < 7; i++) {
                assertTrue(q.getModule(o[0] + i, o[1])); assertTrue(q.getModule(o[0] + i, o[1] + 6));
                assertTrue(q.getModule(o[0], o[1] + i)); assertTrue(q.getModule(o[0] + 6, o[1] + i));
            }
            assertFalse(q.getModule(o[0] + 1, o[1] + 1));
            assertTrue(q.getModule(o[0] + 3, o[1] + 3));
        }
        assertFalse("outside the code is light", q.getModule(-1, 0));
    }

    @Test public void aLongerTextGetsALargerVersionAndHigherEccCostsRoom() {
        String pair = "meridian://pair?host=192.168.1.20&port=37421&code=482913&key=" + "a".repeat(64);
        QrCode low = QrCode.encodeText(pair, QrCode.Ecc.LOW), high = QrCode.encodeText(pair, QrCode.Ecc.HIGH);
        assertTrue(low.version > 1);
        assertTrue(high.version >= low.version);
        assertEquals(low.version * 4 + 17, low.size);
        assertEquals("the same text gives the same code", low.size, QrCode.encodeText(pair, QrCode.Ecc.LOW).size);
    }

    @Test public void tooMuchDataIsRefused() {
        try { QrCode.encodeText("x".repeat(3000), QrCode.Ecc.HIGH); fail(); } catch (DataTooLongException expected) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
    }

    @Test public void segmentsPickTheirMode() {
        assertEquals(QrSegment.Mode.NUMERIC, QrSegment.makeSegments("0123456789").get(0).mode);
        assertEquals(QrSegment.Mode.ALPHANUMERIC, QrSegment.makeSegments("HELLO WORLD").get(0).mode);
        assertEquals(QrSegment.Mode.BYTE, QrSegment.makeSegments("hello world").get(0).mode);
    }
}
