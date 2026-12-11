package meridian.library.words;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;

import org.junit.Test;

/** The library's word rules, on their own: folding, stemming, splitting and stop words (the search and index tests use them through other stations). */
public class WordsTest {
    @Test public void foldDropsMarksAndCase() {
        assertEquals("ccd sz", Words.fold("ČĆĐ Šž"));
        assertEquals("", Words.fold(null));
    }

    @Test public void stemCutsOnlyLongEnoughWords() {
        assertEquals("runn", Words.stem("running"));
        assertEquals("card", Words.stem("cards"));
        assertEquals("gpu", Words.stem("gpu"));
        assertEquals("bus", Words.stem("bus"));      /* too short for the plural rule */
    }

    @Test public void wordsJoinShortHyphenPairsAndKeepDottedNames() {
        assertEquals(Arrays.asList("wifi", "e-mail", "llama.cpp"), Words.words("Wi-Fi e-mail, llama.cpp!"));   /* only halves of at most 3 letters join, as in the old engine */
        assertEquals(Arrays.asList("ok"), Words.words("a ok"));   /* one-letter words are dropped */
    }

    @Test public void toksDropStopWordsInBothLanguagesAndStem() {
        assertEquals(Arrays.asList("phon", "crash"), Words.toks("the phones are crashing"));
        assertEquals(Arrays.asList("termux"), Words.toks("kako da termux"));
        assertTrue(Words.STOP.contains("constructor"));
    }
}
