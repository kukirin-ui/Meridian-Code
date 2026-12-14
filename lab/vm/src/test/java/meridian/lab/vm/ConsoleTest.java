package meridian.lab.vm;

import static org.junit.Assert.assertEquals;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.Test;

public class ConsoleTest {
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> lines(Map<String, Object> r) { return (List<Map<String, Object>>) r.get("lines"); }

    @Test(timeout = 30000)
    public void linesComeWholeWithoutColoursOrCarriageReturns() {
        Console c = new Console();
        Console.Source s = c.source("console");
        byte[] b = "\u001b[1;32mWelcome\u001b[0m to Alpine\r\nlo".getBytes(StandardCharsets.UTF_8);
        s.feed(b, 0, b.length);
        byte[] rest = "gin: ".getBytes(StandardCharsets.UTF_8);
        s.feed(rest, 0, rest.length);
        assertEquals(1, lines(c.since(0, 100)).size());
        s.end();
        List<Map<String, Object>> l = lines(c.since(0, 100));
        assertEquals("Welcome to Alpine", l.get(0).get("text"));
        assertEquals("login: ", l.get(1).get("text"));
        assertEquals("console", l.get(1).get("src"));
    }

    @Test(timeout = 30000)
    public void aCharacterSplitBetweenTwoReadsStaysWhole() {
        Console c = new Console();
        Console.Source s = c.source("log");
        byte[] b = "Požun\n".getBytes(StandardCharsets.UTF_8);
        for (int i = 0; i < b.length; i++) s.feed(b, i, 1);
        assertEquals("Požun", lines(c.since(0, 10)).get(0).get("text"));
    }

    @Test(timeout = 30000)
    public void theOldestLinesGoAndTheReaderIsToldHowManyItMissed() {
        Console c = new Console();
        for (int i = 0; i < Console.MAX_LINES + 10; i++) c.note("line " + i);
        Map<String, Object> r = c.since(0, 5);
        assertEquals(10L, r.get("missed"));
        assertEquals("line 10", lines(r).get(0).get("text"));
        assertEquals(15L, r.get("next"));
        Map<String, Object> tail = c.since(Console.MAX_LINES + 9, 5);
        assertEquals(1, lines(tail).size());
        assertEquals(0L, tail.get("missed"));
    }
}
