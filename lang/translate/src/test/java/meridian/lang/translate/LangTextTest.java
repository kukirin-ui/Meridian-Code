package meridian.lang.translate;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;

import org.junit.Test;

/** Core · Translator without Android: glossary, protection of code and commands, the language guess, the parts. */
public class LangTextTest {

    static final String G = "# comment\nOpen in Parallel\tOtvori u Parallelu\nRun\tPokreni\n\nbad line without tab\nThank you\tHvala\n";

    @Test public void glossaryIsExactBothWays() {
        LangText.Glossary g = LangText.Glossary.parse(G);
        assertEquals(3, g.size());
        assertEquals("Otvori u Parallelu", g.exact("open in parallel", "hr"));
        assertEquals("Open in Parallel", g.exact("Otvori u  Parallelu", "en"));
        assertEquals("Pokreni.", g.exact("Run.", "hr"));
        assertEquals("Hvala!", g.exact("Thank you!", "hr"));
        assertNull("only a whole-message match counts", g.exact("Run the tests", "hr"));
        assertNull(LangText.Glossary.parse(null).exact("Run", "hr"));
    }

    @Test public void codeCommandsPathsAndCardsNeverReachTheEngine() {
        String text = "Pokreni ovo:\n```bash\npkg install llama-cpp\n```\nPa onda `llama-server -m x.gguf` s -ngl 40.\n"
            + "cd ~/meridian\nVidi https://github.com/ggml-org/llama.cpp i karticu K01 ili r12-big-vocab-output-layer.\n"
            + "Datoteka model.gguf je u /sdcard/Download/models/.\nNO CARD\nOPEN_APP: parallel";
        LangText.Protected p = LangText.protect(text);
        for (String kept : new String[] { "pkg install llama-cpp", "llama-server -m x.gguf", "-ngl 40", "cd ~/meridian", "https://github.com/ggml-org/llama.cpp",
                                          "K01", "r12-big-vocab-output-layer", "model.gguf", "/sdcard/Download/models/", "NO CARD", "OPEN_APP: parallel" })
            assertFalse("left for the engine: " + kept, p.text.contains(kept));
        assertTrue("the Croatian words stay for the engine", p.text.contains("Pokreni ovo") && p.text.contains("karticu"));
        LangText.Restored r = LangText.restore(p.text, p.parts);
        assertEquals(0, r.lost);
        assertEquals(text, r.text);
    }

    @Test public void learnCardBlockStaysWhole() {
        String text = "Evo:\nLEARN_CARD\nTitle: x\nMethod: pkg install y\nEND_CARD\nkraj";
        LangText.Protected p = LangText.protect(text);
        assertFalse(p.text.contains("LEARN_CARD"));
        assertEquals(text, LangText.restore(p.text, p.parts).text);
    }

    @Test public void anEngineThatMovesSpacesInsidePlaceholdersIsFine() {
        LangText.Protected p = LangText.protect("Pokreni `ls -la` sada");
        String engine = p.text.replace("⟦0⟧", "⟦ 0 ⟧").replace("Pokreni", "Run").replace("sada", "now");
        LangText.Restored r = LangText.restore(engine, p.parts);
        assertEquals(0, r.lost);
        assertEquals("Run `ls -la` now", r.text);
    }

    @Test public void aLostOrDoubledPlaceholderIsReported() {
        LangText.Protected p = LangText.protect("A `x` i `y`");
        assertEquals(2, p.parts.size());
        assertEquals(1, LangText.restore("A ⟦0⟧ and", p.parts).lost);
        assertEquals(2, LangText.restore("A ⟦0⟧ ⟦0⟧", p.parts).lost);   /* 0 twice (one bad) and 1 missing */
        assertEquals(1, LangText.restore("A ⟦0⟧ ⟦1⟧ ⟦9⟧", p.parts).lost);
    }

    @Test public void croatianIsRecognised() {
        assertTrue(LangText.looksCroatian("Kako da pokrenem model na mobitelu?"));
        assertTrue(LangText.looksCroatian("Zašto se ruši"));
        assertTrue(LangText.looksCroatian("ajde daj mi komandu da se ne gubim"));
        assertFalse(LangText.looksCroatian("How do I run the model on my phone?"));
        assertFalse("commands alone are not Croatian", LangText.looksCroatian("pkg install llama-cpp"));
        assertFalse(LangText.looksCroatian(""));
        assertFalse("English I is not Croatian i", LangText.looksCroatian("I tried it but I get an error"));
        assertFalse(LangText.looksCroatian("Can you write me a script to do this?"));
        assertFalse(LangText.looksCroatian("I need a fix, my model is not working on the phone"));
        assertFalse(LangText.looksCroatian("I am in Zagreb and I use Termux"));
        assertTrue(LangText.looksCroatian("ja sam u Zagrebu i koristim Termux"));
        assertTrue(LangText.looksCroatian("mogu li dobiti skriptu za to"));
        assertTrue(LangText.looksCroatian("kaj radi ovo"));
        assertEquals("capital I is not counted as Croatian", 0, LangText.count(LangText.HR_WORDS, "I I I"));
        assertEquals("lower-case i and u are", 2, LangText.count(LangText.HR_WORDS, "i u"));
    }

    @Test public void partsKeepSentencesAndNeverExceedTheLimit() {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 40; i++) b.append("Ovo je recenica broj ").append(i).append(". ");
        b.append("\n\nDrugi odlomak.");
        List<String> parts = LangText.chunks(b.toString(), 200);
        assertTrue(parts.size() > 3);
        for (String p : parts) assertTrue(p.length() <= 200);
        assertTrue(String.join(" ", parts).contains("Drugi odlomak."));
        assertEquals(new ArrayList<String>(), LangText.chunks("", 100));
    }

    /** Tried on the engine's own Croatian model: "Zasto ... rusi" came out as "the program is russated" */
    @Test public void croatianWithoutItsMarksIsNotForTheEngine() {
        for (String t : new String[] { "Zasto mi se program rusi kad otvorim praznu datoteku?", "daj mi napravi sta sam reko jucer, al bez onog zadnjeg dijela", "ne radi mi internet na mobitelu kad sam vani a kod kuce radi normalno pa ne znam u cemu je problem" })
            assertTrue(t, LangText.looksCroatian(t) && LangText.unmarked(t));
        for (String t : new String[] { "Zašto mi se program ruši?", "Popravi ovaj kod, lista je prazna.", "Koliko je sati?" }) assertFalse(t, LangText.unmarked(t));
    }
}
