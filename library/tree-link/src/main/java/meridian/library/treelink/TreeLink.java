package meridian.library.treelink;

import java.util.Map;
import meridian.library.card.CardKnowledge;

/**
 * The station's door onto the Knowledge Tree link. The rules are CardKnowledge, one body.
 * This class keeps the name; it does not decide again.
 */
public final class TreeLink {
    private TreeLink() { }

    public static Map<String, Object> knowledge(Map<String, Object> card) { return CardKnowledge.knowledge(card); }

    public static String retrievalTrust(String kind, String tier, String source) { return CardKnowledge.retrievalTrust(kind, tier, source); }

    public static String shownTrust(String cardTrust, String kind, String tier, String source) { return CardKnowledge.shownTrust(cardTrust, kind, tier, source); }

    public static String keepTrust(String existing, String incoming) { return CardKnowledge.keepTrust(existing, incoming); }

    public static boolean sameLibraryCard(String url, String body, String libraryId) { return CardKnowledge.sameLibraryCard(url, body, libraryId); }

    public static String recoverTarget(String libraryId, String urlOwnerId, String linkedId, String linkedUrl, String linkedBody, String libraryUrl, String libraryBody) {
        return CardKnowledge.recoverTarget(libraryId, urlOwnerId, linkedId, linkedUrl, linkedBody, libraryUrl, libraryBody);
    }

    public static String libraryTarget(String libraryId, String linkedId, boolean linkedExists, boolean linkedIsOurs, boolean libraryExists, boolean libraryIsOurs) {
        return CardKnowledge.libraryTarget(libraryId, linkedId, linkedExists, linkedIsOurs, libraryExists, libraryIsOurs);
    }

    public static String keepTitle(String existing, String incoming, String libraryId) { return CardKnowledge.keepTitle(existing, incoming, libraryId); }

    public static String mergeKnowledge(String existing, String fresh) { return CardKnowledge.mergeKnowledge(existing, fresh); }

    public static Map<String, Object> knowledgeResult(boolean wrote, boolean merged, String id, String trust, String why) {
        return CardKnowledge.knowledgeResult(wrote, merged, id, trust, why);
    }

    public static String keepLink(boolean wrote, String previous, String written) { return CardKnowledge.keepLink(wrote, previous, written); }
}
