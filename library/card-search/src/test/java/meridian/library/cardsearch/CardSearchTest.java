package meridian.library.cardsearch;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import meridian.library.cardsearch.CardSearch;
import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

/** Core's LibCardsTest cases for this station */
public class CardSearchTest {
    @Test public void queriesCarryNoSearchSyntax() {
        List<String> t = CardSearch.terms("NameError: \"x\" OR (y*) NEAR -- ć");
        assertEquals(Arrays.asList("nameerror", "or", "near"), t);
        assertEquals("nameerror* OR or* OR near*", CardSearch.match(t));
        assertTrue(CardSearch.terms("").isEmpty());
    }

    @Test public void aSignatureHitOutranksACodeHit() {
        List<String> t = CardSearch.terms("segmentation fault");
        double sig = CardSearch.score(t, "Segmentation fault (core dumped)", "", "a.c", "int *p = 0;", 1);
        double code = CardSearch.score(t, "undefined reference", "", "a.c", "// segmentation fault here", 1);
        double half = CardSearch.score(t, "segmentation error", "", "a.c", "", 50);
        assertTrue(sig > code);
        assertTrue(sig > half);   /* covering every word beats being found often */
        assertFalse(CardSearch.score(t, "x", "", "", "", 1) > 0.5);
    }
}
