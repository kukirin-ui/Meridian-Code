package meridian.library.modelcontext;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import java.util.ArrayList;
import java.util.List;
import org.junit.BeforeClass;
import org.junit.Test;
import meridian.library.index.Index;
import meridian.library.pack.Pack;
import meridian.library.search.Search;

/** The words, the vectors and the reranker together: a reranker that read the cards decides; when it says no, the words do. */
public class FusedTest {
    static final String Q = "How do I check battery health on my phone", WORDS = "g4-7-check-battery-health-on-android", OTHER = "qa-1.4-1013";
    static Index ix; static ModelContext mc;
    @BeforeClass public static void load() throws Exception { Pack p = Pack.builtIn(); ix = new Index(p.cards); mc = new ModelContext(p, new Search(ix)); }

    static Search.Hit hit(String id, double cos, double rerank) { Search.Hit h = new Search.Hit(ix.card(id), cos, 1, cos, false); h.cosine = cos; h.rerank = rerank; return h; }
    static List<String> used(Search.Hit... v) {
        ModelContext.Options o = new ModelContext.Options(); o.app = "chat"; o.k = 1;
        return mc.fused(Q, 3, o, v == null ? null : new ArrayList<>(List.of(v))).used;
    }

    @Test public void theWordsAloneFindTheCard() { assertEquals(List.of(WORDS), used((Search.Hit[]) null)); }
    @Test public void aCardBothFoundIsBeforeOneOnlyTheVectorsFound() { assertEquals(List.of(WORDS), used(hit(OTHER, 0.7, Double.NaN), hit(WORDS, 0.6, Double.NaN))); }
    @Test public void theRerankerDecidesOverBoth() { assertEquals(List.of(OTHER), used(hit(WORDS, 0.9, 0.51), hit(OTHER, 0.3, 0.97))); }
    @Test public void aCardTheRerankerDidNotReadWaitsBehind() { assertEquals(List.of(OTHER), used(hit(WORDS, 0.9, Double.NaN), hit(OTHER, 0.3, 0.8))); }
    @Test public void whenTheRerankerSaysNoTheWordsDecide() { assertEquals(List.of(WORDS), used(hit(OTHER, 0.9, 0.2), hit(WORDS, 0.9, 0.1))); }
    @Test public void itsNoAlsoHoldsForACardOnlyTheVectorsFound() {
        ModelContext.Options o = new ModelContext.Options(); o.app = "chat";
        assertTrue(mc.fused("best pizza in zagreb", 3, o, new ArrayList<>(List.of(hit(OTHER, 0.8, 0.1)))).noCard);
    }
}
