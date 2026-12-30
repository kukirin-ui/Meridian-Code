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
            if (!sums.isEmpty() && !sums.startsWith("https://github.com/termux/")) throw new IllegalArgumentException("the checksum file is not on Termux's own GitHub");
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

    /* ---------------------------------------------------------------- Android's installer, in plain words */

    /** Termux and the add-ons Android ties to it by one shared user (com.termux): all of them must carry one signature */
    public static final String[][] FAMILY = { { APP, "Termux" }, { API, "Termux:API" }, { "com.termux.boot", "Termux:Boot" },
        { "com.termux.widget", "Termux:Widget" }, { "com.termux.styling", "Termux:Styling" }, { "com.termux.tasker", "Termux:Tasker" },
        { "com.termux.window", "Termux:Float" }, { "com.termux.x11", "Termux:X11" } };

    /** the name the owner knows a Termux package by, or null when it is not one of Termux's */
    public static String nameOf(String pkg) {
        for (String[] f : FAMILY) if (f[0].equals(pkg)) return f[1];
        return null;
    }

    /** only Termux add-ons may be offered for removal; com.termux itself holds the owner's models and home directory */
    public static boolean removable(String pkg) {
        return pkg != null && !APP.equals(pkg) && nameOf(pkg) != null;
    }

    /** filter installed Termux packages down to add-ons that may safely be offered for removal (never com.termux) */
    public static java.util.List<String> removableLeftovers(java.util.List<String> installedOthers) {
        java.util.List<String> out = new java.util.ArrayList<>();
        if (installedOthers == null) return out;
        for (String p : installedOthers) if (removable(p)) out.add(p);
        return out;
    }

    /**
     * Android's answer when it refused a file because something from another source holds the Termux shared user
     * (INSTALL_FAILED_SHARED_USER_INCOMPATIBLE, or the same app already there with another signature), in plain words;
     * null for any other refusal. leftovers: the Termux packages installed now, apart from the one being installed.
     */
    public static String sharedUserWords(String what, String androidSays, java.util.List<String> leftovers) {
        String m = androidSays == null ? "" : androidSays.toUpperCase(Locale.ROOT);
        if (!m.contains("SHARED_USER_INCOMPATIBLE") && !m.contains("SHARED USER") && !m.contains("UPDATE_INCOMPATIBLE")) return null;
        boolean hasTermux = false;
        java.util.List<String> addons = new java.util.ArrayList<>();
        if (leftovers != null) {
            for (String p : leftovers) {
                if (APP.equals(p)) hasTermux = true;
                else if (p != null) addons.add(p);
            }
        }
        StringBuilder names = new StringBuilder();
        int n = addons.size();
        for (int i = 0; i < n; i++) {
            String name = nameOf(addons.get(i));
            names.append(i == 0 ? "" : i == n - 1 ? " and " : ", ").append(name == null ? addons.get(i) : name);
        }
        if (hasTermux) {
            String base = "Android did not install " + what + ": Termux on this phone comes from another source (for example F-Droid or the Play Store). "
                + "Termux holds your models and data, so Core will not offer to remove it. Install " + what + " from the same place as your Termux";
            if (n == 0) return base + ", then tap Set up Termux again.";
            return base + ". Conflicting add-on" + (n == 1 ? "" : "s") + " (" + names + ") may still be removed with the button below, then tap Set up Termux again.";
        }
        if (n == 0) return "Android did not install " + what + ": an older Termux part from another source (F-Droid or the Play Store) is "
            + "still on this phone, perhaps in Secure Folder or another user. Remove it there, then tap Set up Termux again.";
        return "Android did not install " + what + ": " + names + (n == 1 ? " is" : " are") + " still installed from another source "
            + "(F-Droid or the Play Store), and Termux and its add-ons must all come from one place. Remove " + (n == 1 ? "it" : "them")
            + " with the button below, then tap Set up Termux again.";
    }

    /** a download's progress: "7.1 / 112.0 MB · 6 %", or "7.1 MB" when the release gives no size */
    public static String progressWords(long done, long total) {
        double d = done / 1048576.0;
        if (total <= 0) return String.format(Locale.ROOT, "%.1f MB", d);
        long pct = Math.max(0, Math.min(100, done * 100 / total));
        return String.format(Locale.ROOT, "%.1f / %.1f MB \u00b7 %d %%", d, total / 1048576.0, pct);
    }

    /** a stopped run's reason in plain words: an empty or unreadable answer, GitHub's limit, no internet; else as it came */
    public static String plain(String why) {
        if (why == null || why.trim().isEmpty() || "null".equals(why)) return "Core stopped without a reason. Tap Set up Termux to try again.";
        String w = why.toLowerCase(Locale.ROOT);
        if (w.contains("end of input") || w.contains("could not be read") || w.contains("jsonexception"))
            return "GitHub sent Core an empty answer (the internet dropped, or GitHub was busy). Wait a minute, then tap Set up Termux again.";
        if (w.contains("http 403") || w.contains("http 429")) return "GitHub's limit for this hour was reached. Try again in an hour.";
        if (w.contains("unknownhost") || w.contains("unable to resolve") || w.contains("timed out") || w.contains("timeout"))
            return "Core could not reach GitHub: check the internet, then tap Set up Termux again.";
        return why;
    }

    /**
     * Whether Core opens Android's waiting installer screen again when it comes back to the front: it never opened (Android
     * keeps apps in the background from opening screens), or Android's switch "Allow from this source" was turned on while it
     * was open (Android then closes its screen and the install waits with nothing shown). Not within 2 s of opening it.
     */
    public static boolean reopenOnReturn(boolean waiting, boolean shown, boolean allowedNow, boolean allowedWhenShown, long sinceShownMs) {
        return meridian.update.release.ConfirmGate.reopenOnReturn(waiting, shown, allowedNow, allowedWhenShown, sinceShownMs);
    }

    /** the page offers "Open Android's installer" when its screen has waited this long without an answer */
    public static final long OFFER_OPEN_MS = meridian.update.release.ConfirmGate.OFFER_OPEN_MS;
}
