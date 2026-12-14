package meridian.core.constitution;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.kernel.json.Json;
import meridian.kernel.proof.Proof;

/**
 * The Meridian Constitution (conf/constitution.json, shipped read-only inside Core): the rules every app, learner and model
 * obeys. permit() is the gate for a consequential action (rule C4: its proof complete) and the owner's Suspend autonomy
 * (rule C5). A Constitution that cannot be read keeps the actions the code knows as consequential consequential. The old
 * Core Constitution, as plain Java: where the file and the switch live is the phone's (ConstitutionApi).
 */
public final class Constitution {
    private final Map<String, Object> doc; private final String hash;

    /** text: the file's content; null or bad JSON: an empty Constitution (the rules still hold in code) */
    @SuppressWarnings("unchecked")
    public Constitution(String text) {
        Map<String, Object> d = new LinkedHashMap<>(); String h = "";
        if (text != null) try { Object o = Json.parse(text); if (o instanceof Map) { d = (Map<String, Object>) o; h = sha256(text); } } catch (IllegalArgumentException e) { java.util.logging.Logger.getLogger("core.constitution").log(java.util.logging.Level.WARNING, "the text was not valid", e); /* Logger.warning records the failure; this module is plain Java, with no android.util.Log. https://docs.oracle.com/en/java/javase/17/docs/api/java.logging/java/util/logging/Logger.html#log(java.util.logging.Level,java.lang.String,java.lang.Throwable) */ }
        doc = d; hash = h;
    }

    public int version() { return doc.get("version") instanceof Number ? ((Number) doc.get("version")).intValue() : 0; }
    public String hash() { return hash; }

    @SuppressWarnings("unchecked")
    public List<Object> rules() { return doc.get("rules") instanceof List ? (List<Object>) doc.get("rules") : new ArrayList<>(); }

    /** Whether an action is consequential under rule C4. */
    @SuppressWarnings("unchecked")
    public boolean consequential(String action) {
        for (Object r : rules()) if (r instanceof Map && ((Map<String, Object>) r).get("consequential") instanceof List && ((List<Object>) ((Map<String, Object>) r).get("consequential")).contains(action)) return true;
        return action.startsWith("care.files") || action.startsWith("helper.") || action.startsWith("forge.") || action.startsWith("device.") || action.equals("library.backup");
    }

    /** The gate's answer: why (null = permitted) and the rule that refused it. */
    public static final class Verdict { public final String why, rule; Verdict(String why, String rule) { this.why = why; this.rule = rule; } public boolean permitted() { return why == null; } }

    public Verdict permit(boolean suspended, String action, Map<String, Object> proof) {
        if (suspended) return new Verdict("the owner has suspended autonomous activity", "C5");
        if (consequential(action)) {
            List<String> miss = Proof.missing(proof == null ? new LinkedHashMap<>() : proof);
            if (!miss.isEmpty()) return new Verdict("the proof is missing " + String.join(", ", miss), "C4");
        }
        return new Verdict(null, null);
    }

    /** The rules for Core's page. */
    public Map<String, Object> summary(boolean suspended) {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("version", (double) version()); s.put("hash", hash); s.put("suspended", suspended); s.put("rules", rules());
        return s;
    }

    static String sha256(String s) {
        try { StringBuilder b = new StringBuilder(); for (byte x : MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))) b.append(String.format("%02x", x)); return b.toString(); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }
}
