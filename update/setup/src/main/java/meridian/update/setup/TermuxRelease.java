package meridian.update.setup;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Locale;

/**
 * Termux and Termux:API from their own GitHub releases, for Core's one-tap install: which file of the newest release is
 * this phone's, and the SHA-256 the release publishes for it (GitHub's own digest of the asset, else the release's
 * sha256sums file). No version is written here: the newest release is read every time.
 *
 * GitHub's builds of Termux and its plugins are signed with one key, and F-Droid's with another; Android refuses to mix
 * them (they share one user id). So a plugin is installed only when its signer is the installed Termux's signer.
 */
public final class TermuxRelease {
    private TermuxRelease() { }

    public static final String APP = "com.termux", API = "com.termux.api";
    public static final String APP_LATEST = "https://api.github.com/repos/termux/termux-app/releases/latest";
    public static final String API_LATEST = "https://api.github.com/repos/termux/termux-api/releases/latest";

    /** one file to fetch: its name, address, size, the SHA-256 it must have (empty: the release names none yet, see sums) */
    public static final class Asset {
        public final String name, url, sha, sumsUrl; public final long size; public final String tag;
        Asset(String name, String url, long size, String sha, String sumsUrl, String tag) { this.name = name; this.url = url; this.size = size; this.sha = sha; this.sumsUrl = sumsUrl; this.tag = tag; }
    }

    /**
     * The APK for this phone in a release (GitHub's API answer). app: Termux itself (its file names carry the ABI: the
     * phone's first one, else universal; the Android 7+ build when there are two); otherwise Termux:API (one file).
     * Throws IllegalArgumentException with the reason in plain words when the release has no such file.
     */
    public static Asset pick(String releaseJson, boolean app, String abi) {
        try {
            JSONObject r = new JSONObject(releaseJson);
            if (r.optBoolean("prerelease") || r.optBoolean("draft")) throw new IllegalArgumentException("the newest release is not a final one");
            JSONArray a = r.getJSONArray("assets");
            String best = null, url = null, sha = "", sums = ""; long size = 0; int score = -1;
            for (int i = 0; i < a.length(); i++) {
                JSONObject x = a.getJSONObject(i);
                String n = x.optString("name", ""), low = n.toLowerCase(Locale.ROOT);
                if (low.contains("sha256")) { sums = x.optString("browser_download_url", ""); continue; }
                if (!low.endsWith(".apk") || !low.contains("github")) continue;
                if (low.contains("android-5")) continue;   /* Termux's build for Android 5 and 6 */
                int s;
                if (app) {
                    if (abi != null && !abi.isEmpty() && low.contains("_" + abi.toLowerCase(Locale.ROOT) + ".apk")) s = 2;
                    else if (low.contains("_universal.apk")) s = 1;
                    else continue;
                } else s = 1;
                if (s > score) {
                    score = s; best = n; url = x.optString("browser_download_url", ""); size = x.optLong("size", 0);
                    String d = x.optString("digest", "");
                    sha = d.startsWith("sha256:") && d.length() == 71 ? d.substring(7).toLowerCase(Locale.ROOT) : "";
                }
            }
            if (best == null || url.isEmpty()) throw new IllegalArgumentException("the newest " + (app ? "Termux" : "Termux:API") + " release has no file for this phone");
            if (!url.startsWith("https://github.com/termux/")) throw new IllegalArgumentException("the file is not on Termux's own GitHub");
            return new Asset(best, url, size, sha, sums, r.optString("tag_name", ""));
        } catch (JSONException e) { throw new IllegalArgumentException("GitHub's answer could not be read"); }
    }

    /** the SHA-256 of one file in a release's sha256sums text ("<hex>  <name>"), or "" */
    public static String sumOf(String sumsText, String name) {
        if (sumsText == null) return "";
        for (String line : sumsText.split("\n")) {
            String[] f = line.trim().split("\\s+");
            if (f.length == 2 && f[0].matches("[0-9a-fA-F]{64}") && f[1].replace("*", "").equals(name)) return f[0].toLowerCase(Locale.ROOT);
        }
        return "";
    }

    public enum Step { INSTALL, SKIP, OTHER_SOURCE }

    /**
     * What to do with one package. installedSigner: the SHA-256 of the installed package's signer, or null when it is not
     * installed; termuxSigner: the installed Termux's signer (null when Termux is not there); fileSigner: the downloaded
     * file's. A package already there is skipped. A plugin whose file is signed by another key than the installed Termux
     * is not installed: Termux came from another source (F-Droid), and its plugin must come from there too.
     */
    public static Step decide(String installedSigner, String termuxSigner, String fileSigner, boolean app) {
        if (installedSigner != null) return Step.SKIP;
        if (!app && termuxSigner != null && fileSigner != null && !termuxSigner.equals(fileSigner)) return Step.OTHER_SOURCE;
        return Step.INSTALL;
    }

    /** the sentence for Termux from another source */
    public static String otherSource(String what) {
        return "Termux on this phone comes from another source (F-Droid), so " + what + " must come from there too: Android does not mix the two. "
            + "Install it from F-Droid (f-droid.org/packages/" + (what.equals("Termux:API") ? API : APP) + "), then tap Set up Termux again.";
    }
}
