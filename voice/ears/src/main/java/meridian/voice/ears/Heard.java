package meridian.voice.ears;

/**
 * What the phone heard, as the page call the old Chat shell made (MainActivity.z; the runnable n):
 * meridianMesh.onSpeech('text', final), the text escaped for a single-quoted script string.
 */
public final class Heard {
    private Heard() { }

    /** z */
    public static String escape(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ").replace("\r", " ").replace("<", "\\u003c");
    }

    public static String call(String text, boolean last) {
        return "if(window.meridianMesh&&window.meridianMesh.onSpeech){window.meridianMesh.onSpeech('" + escape(text) + "'," + last + ");}";
    }
}
