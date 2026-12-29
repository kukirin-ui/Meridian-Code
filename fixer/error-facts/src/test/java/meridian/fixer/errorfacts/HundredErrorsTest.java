package meridian.fixer.errorfacts;

import static org.junit.Assert.assertEquals;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import meridian.fixer.program.Program;
import org.junit.Test;

/** What gcc, cargo, gradle and npm really printed for a hundred small programs (run on 28 December 2026): the place, the unknown names.
 *  hundred-errors.tsv: id, file, line, names, the text and each program file (base64). */
public class HundredErrorsTest {
    private static String text(String b) { return new String(Base64.getDecoder().decode(b), StandardCharsets.UTF_8); }
    @Test public void theFirstPlaceAndTheNames() throws Exception {
        String all; try (var in = getClass().getResourceAsStream("/hundred-errors.tsv")) { all = new String(in.readAllBytes(), StandardCharsets.UTF_8); }
        List<String> no = new ArrayList<>(); int places = 0, names = 0;
        for (String row : all.trim().split("\n")) {
            String[] c = row.split("\t"); String said = text(c[4]); List<Program.File> prog = new ArrayList<>();
            for (int i = 5; i < c.length; i++) { int at = c[i].indexOf('='); prog.add(new Program.File(c[i].substring(0, at), Arrays.asList(text(c[i].substring(at + 1)).split("\n", -1)))); }
            if (!c[2].isEmpty()) {
                places++; int line = Integer.parseInt(c[2]); List<ErrorFacts.Loc> l = ErrorFacts.locations(said, prog);
                if (l.stream().noneMatch(x -> x.line == line && x.file.equals(c[1]))) no.add(c[0] + ": place " + c[1] + ":" + line + ", got " + (l.isEmpty() ? "none" : l.get(0).file + ":" + l.get(0).line));
            }
            if (!c[3].isEmpty()) for (String n : c[3].split(",")) { names++; if (!ErrorFacts.namesIn(said).contains(n)) no.add(c[0] + ": name " + n + ", got " + ErrorFacts.namesIn(said)); }
        }
        assertEquals(no.size() + " of " + (places + names) + "\n" + String.join("\n", no), 0, no.size());
    }
}
