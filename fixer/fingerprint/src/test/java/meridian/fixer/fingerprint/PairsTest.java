package meridian.fixer.fingerprint;

import org.junit.Test;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

/** 50 pairs that are one failure said twice, and 50 that only look alike: another number, place or time never makes another failure */
public class PairsTest {
    private static String id(String[] x, int at) {
        for (int i = at; i < at + 4; i++) x[i] = x[i].replace("\\\\", "\0").replace("\\n", "\n").replace("\\t", "\t").replace("\\r", "\r").replace('\0', '\\');
        List<String> frames = x[at + 2].isEmpty() ? new ArrayList<>() : Arrays.asList(x[at + 2].split("\\|"));
        return Fingerprint.of(x[at], frames, x[at + 1], x[at + 3]).id;
    }
    @Test public void theSameIsTheSameAndTheOtherIsNot() throws Exception {
        List<String> bad = new ArrayList<>(); int n = 0;
        try (InputStream in = PairsTest.class.getResourceAsStream("/fingerprint-pairs.tsv")) {
            for (String line : new String(in.readAllBytes(), StandardCharsets.UTF_8).split("\n")) {
                if (line.startsWith("#")) continue;
                String[] c = line.split("\t", -1); n++; boolean same = id(c, 3).equals(id(c, 7));
                if (same != c[2].equals("same")) bad.add(c[0] + " " + c[1] + (same ? " are taken for one" : " are taken for two"));
            }
        }
        assertEquals(100, n); assertTrue(String.join("\n", bad), bad.isEmpty());
    }
}
