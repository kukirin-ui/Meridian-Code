package com.meridian.shell;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.junit.Test;

public class Utf8LimitedReaderTest {
    private static final class ChunkedInput extends InputStream {
        private final byte[] data;
        private int at;
        ChunkedInput(byte[] data) { this.data = data; }
        @Override public int read() { return at < data.length ? data[at++] & 0xFF : -1; }
        @Override public int read(byte[] b, int off, int len) {
            if (at >= data.length) return -1;
            int n = Math.min(Math.min(len, 2048), data.length - at);
            System.arraycopy(data, at, b, off, n);
            at += n;
            return n;
        }
    }

    @Test public void decodesUtf8CodePointSplitAcrossInputChunks() throws IOException {
        String expected = "a".repeat(2047) + "€";
        byte[] bytes = (expected + "tail").getBytes(StandardCharsets.UTF_8);
        assertEquals(expected, Utf8LimitedReader.read(new ChunkedInput(bytes), expected.length()));
    }

    @Test public void doesNotSplitSupplementaryCharacterAtCharacterLimit() throws IOException {
        String emoji = new String(Character.toChars(0x1F600));
        String input = "a".repeat(10) + emoji + "tail";
        assertEquals("a".repeat(10), Utf8LimitedReader.read(new ByteArrayInputStream(input.getBytes(StandardCharsets.UTF_8)), 11));
    }

    @Test public void respectsCharacterLimitForAsciiAndReturnsEmptyForNull() throws IOException {
        assertEquals("abc", Utf8LimitedReader.read(new ByteArrayInputStream("abcdef".getBytes(StandardCharsets.UTF_8)), 3));
        assertEquals("", Utf8LimitedReader.read(null, 3));
    }

    @Test public void rejectsInvalidLimits() throws IOException {
        boolean negative = false, overflow = false, nullNegative = false;
        try { Utf8LimitedReader.read(new ByteArrayInputStream(new byte[0]), -1); } catch (IllegalArgumentException expected) { negative = true; }
        try { Utf8LimitedReader.read(new ByteArrayInputStream(new byte[0]), Integer.MAX_VALUE); } catch (IllegalArgumentException expected) { overflow = true; }
        try { Utf8LimitedReader.read(null, -1); } catch (IllegalArgumentException expected) { nullNegative = true; }
        assertTrue(negative && overflow && nullNegative);
    }
}
