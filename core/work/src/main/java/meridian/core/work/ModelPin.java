package meridian.core.work;

/**
 * The shell Core runs to download one pinned model. The pin is checked here, before it is quoted, so a bad asset
 * cannot become a command. The download itself is engine/start-port/script/fetch-model.sh (the same one setup uses):
 * size and SHA-256, resume, a file that does not match is not kept.
 */
public final class ModelPin {
    private ModelPin() { }

    /** one command: fetch-model.sh NAME URL SHA SIZE $HOME/models/NAME */
    public static String script(String name, String url, String sha, long size) {
        if (name == null || !name.matches("[A-Za-z0-9._-]{1,180}") || name.contains("..") || name.startsWith("."))
            throw new IllegalArgumentException("the model file's name is not usable");
        if (url == null || !url.startsWith("https://") || url.length() > 500 || badUrl(url))
            throw new IllegalArgumentException("the model address is not a plain https URL");
        if (sha == null || !sha.matches("[0-9a-f]{64}"))
            throw new IllegalArgumentException("the model checksum is not a SHA-256");
        if (size < 1 || size > 20_000_000_000L)
            throw new IllegalArgumentException("the model size is not usable");
        return "sh \"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}/start-port/script/fetch-model.sh\" '"
            + name + "' '" + url + "' '" + sha + "' " + size + " \"$HOME/models/" + name + "\"";
    }

    /** a single-quoted shell word cannot hold a quote, a backslash or a control character */
    private static boolean badUrl(String url) {
        for (int i = 0; i < url.length(); i++) {
            char c = url.charAt(i);
            if (c <= 32 || c == '\'' || c == '\\') return true;
        }
        return false;
    }
}
