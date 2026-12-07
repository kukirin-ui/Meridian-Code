package meridian.library.treelink;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import meridian.library.card.CardRules;
import meridian.library.treelink.TreeLink;
import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

/** Core's LibCardsTest cases for this station */
public class TreeLinkTest {
    @Test public void aSandboxPassBecomesKnowledgeButNotPhoneVerified() {
        Map<String, Object> m = CardRules.check(card("python", "NameError: x", "x = 1"), "parallel", 5).m;
        Map<String, Object> k = TreeLink.knowledge(m);
        assertEquals(m.get("id"), k.get("id"));
        assertEquals("OBSERVED", k.get("trust"));
        assertEquals("lib:" + m.get("id"), k.get("url"));
        String body = String.valueOf(k.get("body"));
        assertTrue(body.contains("PROVEN (sandbox)"));
        assertTrue(body.contains(String.valueOf(m.get("id"))));
        assertFalse(body.contains("VERIFIED"));
        assertEquals(k.get("id"), TreeLink.knowledge(m).get("id"));
        assertEquals("OBSERVED", TreeLink.retrievalTrust("fix", "proven", "generator"));
    }

    @Test public void aLessonIsNotAKnowledgeCard() {
        Map<String, Object> m = CardRules.check(lesson("return gcd(a % b, b)", "return gcd(a // b, b)", "crash"), "parallel", 1).m;
        assertEquals(null, TreeLink.knowledge(m));
        assertEquals("OBSERVED", TreeLink.retrievalTrust("lesson", "failed", "generator"));
    }

    @Test public void aGeneratorCannotPromoteAFixToVerified() {
        Map<String, Object> m = CardRules.check(card("python", "E", "x=1").replace("\"proven\"", "\"verified\""), "parallel", 1).m;
        assertEquals("verified", m.get("tier"));
        assertEquals("OBSERVED", TreeLink.knowledge(m).get("trust"));
        assertFalse(String.valueOf(TreeLink.knowledge(m).get("body")).contains("VERIFIED"));
        assertEquals("OBSERVED", TreeLink.retrievalTrust("fix", "verified", "generator"));
        assertEquals("OBSERVED", TreeLink.retrievalTrust("fix", "verified", "code"));
        assertEquals("OBSERVED", TreeLink.retrievalTrust("fix", "verified", "parallel"));
        assertEquals("OBSERVED", TreeLink.retrievalTrust("fix", "verified", ""));
        assertEquals("OBSERVED", TreeLink.retrievalTrust("fix", "verified", null));
    }

    @Test public void aPhoneCheckStaysVerified() {
        Map<String, Object> m = CardRules.check(card("python", "E", "x=1").replace("\"proven\"", "\"verified\"").replace("\"generator\"", "\"diagnose\""), "parallel", 1).m;
        assertEquals("VERIFIED", TreeLink.knowledge(m).get("trust"));
        assertTrue(String.valueOf(TreeLink.knowledge(m).get("body")).contains("VERIFIED (phone)"));
        assertEquals("VERIFIED", TreeLink.retrievalTrust("fix", "verified", "diagnose"));
        assertEquals("VERIFIED", TreeLink.retrievalTrust("fix", "verified", "user"));
    }

    @Test public void repeatedIntakeIsTheSameCard() {
        Map<String, Object> m = CardRules.check(card("python", "NameError: x", "x = 1"), "parallel", 5).m;
        Map<String, Object> a = TreeLink.knowledge(m);
        Map<String, Object> b = TreeLink.knowledge(m);
        assertEquals(a.get("id"), b.get("id"));
        assertEquals(a.get("trust"), b.get("trust"));
        String once = TreeLink.mergeKnowledge(String.valueOf(a.get("body")), String.valueOf(b.get("body")));
        assertEquals(once, TreeLink.mergeKnowledge(once, String.valueOf(b.get("body"))));
    }

    @Test public void provenAfterVerifiedDoesNotDowngradeTrust() {
        assertEquals("VERIFIED", TreeLink.keepTrust("VERIFIED", "OBSERVED"));
        assertEquals("VERIFIED", TreeLink.keepTrust("VERIFIED", "proven"));
        assertEquals("VERIFIED", TreeLink.keepTrust("OBSERVED", "VERIFIED"));
        String old = "Grade: VERIFIED (phone)\nLibrary: F-1\nTier: verified\nSource: diagnose\nIntent: keep the phone check\nContext: c\nMethod: m\nFile: a.py\nTest: t\nHash: h\n";
        String fresh = "Grade: PROVEN (sandbox)\nLibrary: F-1\nTier: proven\nSource: generator\nIntent: keep the phone check\nContext: c\nMethod: m\nFile: a.py\nTest: t\nHash: h2";
        String merged = TreeLink.mergeKnowledge(old, fresh);
        assertTrue(merged.contains("VERIFIED (phone)"));
        assertTrue(merged.contains("Hash: h2"));
        assertEquals(merged, TreeLink.mergeKnowledge(merged, fresh));
    }

    @Test public void richerKnowledgeSurvivesTheLibraryBlock() {
        String fresh = String.valueOf(TreeLink.knowledge(CardRules.check(card("python", "E", "x=1"), "parallel", 1).m).get("body"));
        String id = libraryId(fresh);
        String existing = "Owner note: also stops the boot loop.\n\n" + fresh + "\n\nSeen again on the bench.";
        String again = fresh.replace("Hash: ", "Hash: newer-");
        String merged = TreeLink.mergeKnowledge(existing, again);
        assertTrue(merged.contains("Owner note: also stops the boot loop."));
        assertTrue(merged.contains("Seen again on the bench."));
        assertTrue(merged.contains("Hash: newer-"));
        assertEquals(1, countOf(merged, "Library: " + id));
        assertEquals("the longer title about this fix", TreeLink.keepTitle("the longer title about this fix", "short", id));
        assertEquals("Note", TreeLink.keepTitle("Note", "Fix the NameError in the boot path", "F-abc"));
        assertEquals("Fix the NameError", TreeLink.keepTitle("F-abc", "Fix the NameError", "F-abc"));
        assertEquals("Fix the NameError", TreeLink.keepTitle("", "Fix the NameError", "F-abc"));
        assertEquals("Fix the NameError", TreeLink.keepTitle("untitled", "Fix the NameError", "F-abc"));
        assertEquals("Note", TreeLink.keepTitle("Note", "", "F-abc"));
    }

    @Test public void aCollidingIdIsNotTheLibraryCard() {
        assertFalse(TreeLink.sameLibraryCard("note:other", "some other card", "F-abc"));
        assertTrue(TreeLink.sameLibraryCard("lib:F-abc", "unrelated body", "F-abc"));
        assertEquals("F-abc", TreeLink.libraryTarget("F-abc", "other-card", true, false, false, false));
        assertEquals("other-card", TreeLink.libraryTarget("F-abc", "other-card", true, true, false, false));
        assertEquals("k-F-abc", TreeLink.libraryTarget("F-abc", "other-card", true, false, true, false));
        assertEquals("F-abc", TreeLink.libraryTarget("F-abc", "F-abc", false, false, false, false));
        assertEquals("F-abc", TreeLink.libraryTarget("F-abc", "F-abc", true, true, true, true));
    }

    @Test public void mirrorTrustFollowsTheCardAndNeverPromotesASandboxPass() {
        assertEquals("OBSERVED", TreeLink.shownTrust(null, "fix", "proven", "generator"));
        assertEquals("OBSERVED", TreeLink.shownTrust("", "fix", "proven", "generator"));
        assertEquals("OBSERVED", TreeLink.shownTrust("OBSERVED", "fix", "proven", "generator"));
        assertEquals("OBSERVED", TreeLink.shownTrust("", "fix", "verified", "parallel"));
        assertEquals("VERIFIED", TreeLink.shownTrust("", "fix", "verified", "diagnose"));
        assertEquals("VERIFIED", TreeLink.shownTrust("VERIFIED", "fix", "proven", "generator"));
        assertEquals("VERIFIED", TreeLink.shownTrust("OBSERVED", "fix", "verified", "user"));
        assertEquals("OBSERVED", TreeLink.shownTrust("", "lesson", "failed", "generator"));
    }

    @Test public void aMentionIsNotTheLibraryCardButOneMarkerStillIs() {
        assertFalse(TreeLink.sameLibraryCard("note:other", "see Library: F-abc in the margin", "F-abc"));
        String block = "Grade: PROVEN (sandbox)\nLibrary: F-abc\nTier: proven\nSource: generator\nIntent: i\nContext: c\nMethod: m\nFile: f\nTest: t\nHash: h";
        assertTrue(TreeLink.sameLibraryCard("https://changed", block, "F-abc"));
        assertTrue(TreeLink.sameLibraryCard("lib:F-abc", "the body was rewritten", "F-abc"));
        assertFalse(TreeLink.sameLibraryCard("https://changed", "the body was rewritten", "F-abc"));
    }

    @Test public void aMismatchedMarkerStillFindsTheSameCard() {
        String block = "Grade: VERIFIED (phone)\nLibrary: F-abc\nTier: verified\nSource: diagnose\nIntent: i\nContext: c\nMethod: m\nFile: f\nTest: t\nHash: h";
        assertEquals("F-abc", TreeLink.recoverTarget("F-abc", "", "other", "", "", "https://changed", block));
        assertEquals("doc-1", TreeLink.recoverTarget("F-abc", "doc-1", "other", "https://x", "plain", "", ""));
        assertEquals("other", TreeLink.recoverTarget("F-abc", "", "other", "lib:F-abc", "rewritten", "", ""));
        assertEquals(null, TreeLink.recoverTarget("F-abc", "", "other-card", "note:other", "see Library: F-abc here", "note:x", "plain"));
        assertEquals("k-F-abc", TreeLink.libraryTarget("F-abc", "other-card", true, false, true, false));
    }

    @Test public void aFailedWriteDoesNotReplaceTheLinkAndCanBeRetried() {
        Map<String, Object> failed = TreeLink.knowledgeResult(false, false, "", "", "mind closed");
        assertEquals(false, failed.get("created"));
        assertEquals(false, failed.get("merged"));
        assertEquals("mind closed", failed.get("why"));
        assertFalse(failed.containsKey("id"));
        assertEquals("F-kept", TreeLink.keepLink(false, "F-kept", "F-new"));
        Map<String, Object> retried = TreeLink.knowledgeResult(true, false, "F-kept", "OBSERVED", "");
        assertEquals(true, retried.get("created"));
        assertEquals(false, retried.get("merged"));
        assertEquals("F-kept", retried.get("id"));
        Map<String, Object> again = TreeLink.knowledgeResult(true, true, "F-kept", "OBSERVED", "");
        assertEquals(false, again.get("created"));
        assertEquals(true, again.get("merged"));
        assertEquals("F-kept", again.get("id"));
    }

    @Test public void mismatchedLibraryBlockIsReplacedByOneCanonicalBlock() {
        String old = "User note: retain this.\n\nGrade: PROVEN (sandbox)\nLibrary: F-old\nTier: proven\nSource: generator\nIntent: stale\nContext: old\nMethod: old\nFile: old\nTest: old\nHash: oldhash\n\nBench provenance: retained";
        String fresh = "Grade: PROVEN (sandbox)\nLibrary: F-new\nTier: proven\nSource: generator\nIntent: fresh\nContext: new\nMethod: new\nFile: new\nTest: new\nHash: newhash";
        String merged = TreeLink.mergeKnowledge(old, fresh);
        assertTrue(merged.contains("User note: retain this."));
        assertTrue(merged.contains("Bench provenance: retained"));
        assertEquals(1, countOf(merged, "Library: F-new"));
        assertEquals(0, countOf(merged, "Library: F-old"));
    }

    @Test public void libraryIdentityCannotCrossAdjacentGradeBlocks() {
        String body = "Grade: first\nIntent: first\nLibrary: F-first\n\nGrade: second\nIntent: second\nHash: secondhash";
        assertFalse(TreeLink.sameLibraryCard("stale-url", body, "F-first"));
        String valid = "Grade: first\nLibrary: F-first\nHash: firsthash\n\nGrade: second\nHash: secondhash";
        assertTrue(TreeLink.sameLibraryCard("stale-url", valid, "F-first"));
    }
    private static String card(String lang, String sig, String fixed) {
        return "{\"kind\":\"fix\",\"tier\":\"proven\",\"lang\":\"" + lang + "\",\"error\":{\"signature\":\"" + sig + "\",\"text\":\"Traceback\"},"
            + "\"wrong\":\"print(x)\",\"fixed\":\"" + fixed + "\",\"file\":\"main.py\",\"line\":3,\"source\":\"generator\",\"app\":\"gaming\"}";
    }
    private static String lesson(String wrong, String tried, String outcome) {
        return "{\"kind\":\"lesson\",\"tier\":\"failed\",\"lang\":\"python\",\"error\":{\"signature\":\"python: RecursionError: maximum recursion depth exceeded\",\"text\":\"Traceback\"},"
            + "\"wrong\":\"" + wrong + "\",\"tried\":\"" + tried + "\",\"file\":\"main.py\",\"line\":5,\"outcome\":\"" + outcome + "\",\"by\":\"helper:qwen\",\"view\":\"pdb stopped at main.py:5\",\"source\":\"generator\"}";
    }

    private static String libraryId(String body) {
        for (String line : body.split("\n")) if (line.startsWith("Library: ")) return line.substring("Library: ".length()).trim();
        return "";
    }
    private static int countOf(String body, String needle) {
        int n = 0, i = 0;
        while ((i = body.indexOf(needle, i)) >= 0) { n++; i += needle.length(); }
        return n;
    }
}
