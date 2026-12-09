package meridian.library.card;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * What a stored fix-library card becomes in Core's Knowledge Tree (the Mind), and how the two stay linked: the old Core
 * LibCards lines 275-504, bodies unchanged (CardRules holds the rest of LibCards; its json() is kernel/json's).
 */
public final class CardKnowledge {
    private CardKnowledge() { }

    /* ---------- what a stored library card becomes in the Knowledge Tree ---------- */

    /**
     * The Knowledge Tree card for a row Core already stored, or null when this row is not knowledge.
     * A lesson is not. A sandbox pass (tier proven) is OBSERVED, never phone-VERIFIED. A generator
     * cannot promote: tier verified from source generator or code stays OBSERVED. Only a phone-side
     * source (diagnose, user) with tier verified is VERIFIED. The id is the library id, so a repeat
     * is the same card.
     */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> knowledge(Map<String, Object> card) {
        if (card == null || !"fix".equals(String.valueOf(card.get("kind")))) return null;
        String tier = String.valueOf(card.get("tier") == null ? "" : card.get("tier"));
        if (!"proven".equals(tier) && !"verified".equals(tier)) return null;
        String source = String.valueOf(card.get("source") == null ? "" : card.get("source"));
        String trust = retrievalTrust("fix", tier, source);
        String id = String.valueOf(card.get("id") == null ? "" : card.get("id"));
        if (id.isEmpty()) return null;
        Object io = card.get("icm");
        Map<String, Object> icm = io instanceof Map ? (Map<String, Object>) io : new LinkedHashMap<String, Object>();
        String intent = text(icm.get("intent")), context = text(icm.get("context")), method = text(icm.get("method"));
        Object to = card.get("test");
        Map<String, Object> test = to instanceof Map ? (Map<String, Object>) to : new LinkedHashMap<String, Object>();
        String grade = "VERIFIED".equals(trust) ? "VERIFIED (phone)" : "PROVEN (sandbox)";
        String body = "Grade: " + grade
            + "\nLibrary: " + id
            + "\nTier: " + tier
            + "\nSource: " + source
            + "\nIntent: " + intent
            + "\nContext: " + context
            + "\nMethod: " + method
            + "\nFile: " + text(card.get("file"))
            + "\nTest: " + text(test.get("cmd"))
            + "\nHash: " + text(test.get("hash"));
        Map<String, Object> out = new LinkedHashMap<String, Object>();
        out.put("id", id);
        out.put("title", intent.isEmpty() ? id : intent);
        out.put("body", body);
        out.put("trust", trust);
        out.put("url", "lib:" + id);
        return out;
    }

    /** How retrieval and the mirror may label a library row. Proven is never phone-VERIFIED. Only diagnose and user may be VERIFIED. */
    public static String retrievalTrust(String kind, String tier, String source) {
        if (!"fix".equals(kind)) return "OBSERVED";
        if ("verified".equals(tier) && ("diagnose".equals(source) || "user".equals(source))) return "VERIFIED";
        return "OBSERVED";
    }

    /**
     * One label for the library row and its knowledge card. The card's stored trust is kept when it is stronger,
     * so a later sandbox pass does not show the same knowledge as both VERIFIED and OBSERVED.
     * An empty card trust means there is no card yet: the library evidence alone decides, and a sandbox pass stays OBSERVED.
     */
    public static String shownTrust(String cardTrust, String kind, String tier, String source) {
        String base = retrievalTrust(kind, tier, source);
        if (cardTrust == null || cardTrust.trim().isEmpty()) return base;
        return keepTrust(cardTrust, base);
    }

    /** Kernel.Trust order, weakest first. A later sandbox pass must not replace a phone VERIFIED. */
    private static final String[] TRUST_ORDER = { "UNVERIFIED", "INFERRED", "SOURCE", "OBSERVED", "VERIFIED" };

    public static String keepTrust(String existing, String incoming) {
        int a = trustRank(existing), b = trustRank(incoming);
        if (a < 0 && b < 0) return "OBSERVED";
        if (a >= b) return existing.trim().toUpperCase(Locale.ROOT);
        return incoming.trim().toUpperCase(Locale.ROOT);
    }

    private static int trustRank(String s) {
        if (s == null) return -1;
        String n = s.trim().toUpperCase(Locale.ROOT);
        for (int i = 0; i < TRUST_ORDER.length; i++) if (TRUST_ORDER[i].equals(n)) return i;
        return -1;
    }

    /**
     * True only for this library record. The url lib:id is enough. Otherwise the body must contain this id's own
     * Grade..Hash block. A note that merely mentions the id is not this card.
     */
    public static boolean sameLibraryCard(String url, String body, String libraryId) {
        if (libraryId == null || libraryId.isEmpty()) return false;
        if (("lib:" + libraryId).equals(url)) return true;
        return libraryBlock(body, libraryId);
    }

    /** The doc id to update when one marker still matches, or null when neither candidate is this card. */
    public static String recoverTarget(String libraryId, String urlOwnerId, String linkedId, String linkedUrl, String linkedBody, String libraryUrl, String libraryBody) {
        if (libraryId == null || libraryId.isEmpty()) return null;
        if (urlOwnerId != null && !urlOwnerId.isEmpty()) return urlOwnerId;
        if (linkedId != null && !linkedId.isEmpty() && sameLibraryCard(linkedUrl, linkedBody, libraryId)) return linkedId;
        if (sameLibraryCard(libraryUrl, libraryBody, libraryId)) return libraryId;
        return null;
    }

    private static boolean libraryBlock(String body, String libraryId) {
        if (body == null) return false;
        String[] lines = body.replace("\r\n", "\n").split("\n", -1);
        for (int i = 0; i < lines.length; i++) {
            if (!lines[i].startsWith("Grade: ")) continue;
            boolean lib = false, hash = false;
            for (int j = i + 1; j < lines.length && j < i + 16; j++) {
                // A new Grade heading terminates this block. Do not let a later
                // block's Library marker or Hash complete this one.
                if (lines[j].startsWith("Grade: ")) break;
                if (lines[j].equals("Library: " + libraryId)) lib = true;
                if (lines[j].startsWith("Hash: ")) hash = true;
            }
            if (lib && hash) return true;
        }
        return false;
    }

    /**
     * Which doc id may be written. An existing row is used only when it is this library card.
     * A taken id that belongs to someone else is never returned.
     */
    public static String libraryTarget(String libraryId, String linkedId, boolean linkedExists, boolean linkedIsOurs, boolean libraryExists, boolean libraryIsOurs) {
        if (linkedExists && linkedIsOurs && linkedId != null && !linkedId.isEmpty()) return linkedId;
        if (libraryExists && libraryIsOurs) return libraryId;
        if (!libraryExists) return libraryId;
        if (linkedId != null && !linkedId.isEmpty() && !linkedExists && !linkedId.equals(libraryId)) return linkedId;
        return "k-" + libraryId;
    }

    /** Keep a title that already says something. A blank title, or one that is only the library id, may be replaced. Length does not win. */
    public static String keepTitle(String existing, String incoming, String libraryId) {
        String e = existing == null ? "" : existing.trim();
        String n = incoming == null ? "" : incoming.trim();
        if (!genericTitle(e, libraryId)) return e;
        if (!n.isEmpty()) return n;
        if (!e.isEmpty()) return e;
        return libraryId == null ? "" : libraryId;
    }

    private static boolean genericTitle(String title, String libraryId) {
        if (title == null || title.isEmpty()) return true;
        if (libraryId != null && title.equals(libraryId)) return true;
        String t = title.toLowerCase(Locale.ROOT);
        return t.equals("untitled") || t.equals("card") || t.equals("fix");
    }

    /**
     * Replace this library's own Grade..Hash block with the new one. Text outside that block stays, once.
     * A phone verification mentioned on the old card is kept even when the new block is only a sandbox pass.
     */
    public static String mergeKnowledge(String existing, String fresh) {
        String f = fresh == null ? "" : fresh.trim();
        String e = existing == null ? "" : existing.replace("\r\n", "\n");
        if (f.isEmpty()) return e.trim();
        if (e.trim().isEmpty()) return f;
        String id = libraryLine(f);
        String merged;
        if (!id.isEmpty()) {
            // This method is called only after Mind.put has established ownership
            // of the document. Remove stale/mismatched Library blocks as well as
            // the current id's block, then append exactly one canonical block.
            String rest = removeLibraryBlocks(e).trim();
            if (e.contains(f) && rest.equals(e.trim())) merged = e.trim();
            else merged = rest.isEmpty() ? f : rest + "\n\n" + f;
        } else if (e.contains(f)) merged = e.trim();
        else merged = e.trim() + "\n\n" + f;
        if (e.contains("VERIFIED (phone)") && !merged.contains("VERIFIED (phone)")) merged = "Provenance: VERIFIED (phone)\n\n" + merged;
        return merged;
    }

    private static String libraryLine(String body) {
        for (String line : body.split("\n", -1)) if (line.startsWith("Library: ")) return line.substring("Library: ".length()).trim();
        return "";
    }

    private static String removeLibraryBlocks(String body) {
        String[] lines = body.split("\n", -1);
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < lines.length;) {
            if (!lines[i].startsWith("Grade: ")) {
                if (b.length() > 0) b.append('\n');
                b.append(lines[i++]);
                continue;
            }
            int limit = i + 1;
            while (limit < lines.length && !lines[limit].startsWith("Grade: ")) limit++;
            boolean hasLibrary = false;
            int hash = -1;
            for (int j = i + 1; j < limit; j++) {
                if (lines[j].startsWith("Library: ")) hasLibrary = true;
                if (lines[j].startsWith("Hash: ")) hash = j;
            }
            // Remove only a complete Library block, and only through its Hash line.
            // A later Grade starts another block. Text after Hash stays.
            if (!(hasLibrary && hash >= 0)) {
                for (int j = i; j < limit; j++) {
                    if (b.length() > 0) b.append('\n');
                    b.append(lines[j]);
                }
            } else {
                for (int j = hash + 1; j < limit; j++) {
                    if (b.length() > 0) b.append('\n');
                    b.append(lines[j]);
                }
            }
            i = limit;
        }
        return b.toString().replaceAll("[ \\t]*\n[ \\t]*(\n[ \\t]*)+", "\n\n").trim();
    }

    /** The answer LibStore returns. created is true only when a new card was actually inserted. */
    public static Map<String, Object> knowledgeResult(boolean wrote, boolean merged, String id, String trust, String why) {
        Map<String, Object> out = new LinkedHashMap<String, Object>();
        out.put("created", wrote && !merged);
        out.put("merged", wrote && merged);
        if (!wrote) {
            out.put("why", why == null || why.isEmpty() ? "the knowledge card was not written" : why);
            return out;
        }
        out.put("id", id == null ? "" : id);
        out.put("trust", trust == null ? "" : trust);
        return out;
    }

    /** A failed write must not replace a link that already points at a real card. */
    public static String keepLink(boolean wrote, String previous, String written) {
        if (!wrote || written == null || written.isEmpty()) return previous;
        return written;
    }

    private static String text(Object v) { return v == null ? "" : String.valueOf(v).replace('\n', ' ').trim(); }

}
