package meridian.lang.translate;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.GZIPInputStream;

import meridian.kernel.json.Json;

/**
 * The Croatian pack of Core's Translator: Mozilla's "tiny" Croatian <-> English models from
 * github.com/mozilla/firefox-translations-models (MPL-2.0), pinned to one commit and to the SHA-256 of every file, so
 * Core takes exactly these bytes or nothing. About 30 MB to download, about 45 MB on the phone, in Core's own files.
 * Mozilla's storage has the files; GitHub's LFS API is the second way. Each file is checked (size and SHA-256 of the .gz) before it is unpacked; a pair is
 * "ready" only when all its files are, and a marker file says so. The old Core LangPack, without Android in it.
 */
public final class LangPack {
    /** root: where the pack lives (Core's files/lang); net: Core's internet switches for an address */
    private final File root; private final java.util.function.Predicate<String> net;
    public LangPack(File root, java.util.function.Predicate<String> net) { this.root = root; this.net = net; }

    static final String REPO = "mozilla/firefox-translations-models";
    static final String COMMIT = "e7957fc407441a5e3e35bbcbf9d60d9b35764618";

    /** pair, file (.gz in the repository), SHA-256 of the .gz, its size */
    static final String[][] FILES = {
        { "hren", "model.hren.intgemm.alphas.bin", "b0c1857d701bca4c42d8daa8debf4fa93bbc1ab0fc5618330c351cb46c3636d5", "13050395" },
        { "hren", "lex.50.50.hren.s2t.bin", "2537de8fd6f27e31eda0b25d2fd426d1c69e04097ab9020f58b644af635c28a7", "1888089" },
        { "hren", "vocab.hren.spm", "a8bd79201f937ac6a9d186d851a377b436781e5ac8b7b380de548a2683164e38", "394548" },
        { "enhr", "model.enhr.intgemm.alphas.bin", "2a2df3ec36a53804751e182dd6fac77c022e3b660bb068157d2cf30d835ee6e1", "12790833" },
        { "enhr", "lex.50.50.enhr.s2t.bin", "41838505cd67e7cb3ce2d1dd7eae995b74c50af3e26a688154f95914122ccfbb", "1450314" },
        { "enhr", "vocab.enhr.spm", "f3f17acc0672043521abef28d542fe88d3bd6ee1145d7b3f0341cff92344efed", "395216" },
    };
    static final String[] PAIRS = { "hren", "enhr" };

    File dir() { return root; }
    File pairDir(String pair) { return new File(root, pair); }
    public File marker(String pair) { return new File(pairDir(pair), "ok-" + COMMIT.substring(0, 12)); }

    public boolean ready() {
        for (String p : PAIRS) if (!marker(p).isFile()) return false;
        return true;
    }

    public static long totalBytes() { long n = 0; for (String[] f : FILES) n += Long.parseLong(f[3]); return n; }

    /** pair "hren" (Croatian to English) or "enhr", from the text's language and the target */
    public static String pair(String from, String to) { return from + to; }

    /** The engine's configuration for one pair: Firefox's own settings for these models. */
    public String config(String pair) { return config(pairDir(pair), pair); }

    static String config(File d, String pair) {
        String model = new File(d, "model." + pair + ".intgemm.alphas.bin").getAbsolutePath();
        String vocab = new File(d, "vocab." + pair + ".spm").getAbsolutePath();
        String lex = new File(d, "lex.50.50." + pair + ".s2t.bin").getAbsolutePath();
        return "models:\n  - " + model + "\nvocabs:\n  - " + vocab + "\n  - " + vocab + "\nshortlist:\n  - " + lex + "\n  - false\n"
            + "beam-size: 1\nnormalize: 1.0\nword-penalty: 0\nmax-length-break: 128\nmini-batch-words: 1024\nworkspace: 128\n"
            + "max-length-factor: 2.0\nskip-cost: true\ncpu-threads: 0\nquiet: true\nquiet-translation: true\n"
            + "gemm-precision: int8shiftAlphaAll\nalignment: soft\n";
    }

    /** Progress for Core's page: done bytes of all files. */
    public interface Progress { void at(long done, long total); }

    /** Downloads, checks and unpacks every file that is not there yet. Throws with the reason; a failed file is removed. */
    public void download(Progress progress) throws Exception {
        long total = totalBytes(), before = 0;
        for (String pair : PAIRS) {
            if (marker(pair).isFile()) { for (String[] f : FILES) if (f[0].equals(pair)) before += Long.parseLong(f[3]); continue; }
            File d = pairDir(pair);
            d.mkdirs();
            for (String[] f : FILES) {
                if (!f[0].equals(pair)) continue;
                File out = new File(d, f[1]), tmp = new File(d, f[1] + ".gz.part");
                long size = Long.parseLong(f[3]);
                try {
                    fetch(stored(pair, f[1]), f[2], size, tmp, before, total, progress);
                    unpack(tmp, out);
                } finally {
                    tmp.delete();
                }
                before += size;
            }
            new FileOutputStream(marker(pair)).close();
        }
    }

    /** Mozilla's own storage for the models of Firefox Translations, where the same files are now (checked on 2026-12-24:
     *  the repository's media address answers 404) */
    static final String STORE = "https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/models/";
    static final Map<String, String> STORED = Map.of("hren", "hr-en/spring-2024_eIcYjCedS26HE07kVyt5Qw/exported/", "enhr", "en-hr/spring-2024_NcLX56D4SuSpByVVfuAHJQ/exported/");
    static String stored(String pair, String file) { return STORE + STORED.get(pair) + file + ".gz"; }

    /** 3.0.32 both sources in turn (Mozilla's storage, then GitHub's LFS address); the error says which
     *  failed and why in words: a host that cannot be found is the phone's DNS, Private DNS or a VPN, not a wrong address */
    void fetch(String url, String sha, long size, File to, long before, long total, Progress progress) throws Exception {
        StringBuilder why = new StringBuilder();
        for (String href : new String[] { url, "https://github.com/" + REPO }) {
            try {
                String from = href.equals(url) ? url : lfsHref(sha, size);
                if (from == null) throw new Exception("it has no address for the file");
                fetchOne(from, sha, size, to, before, total, progress);
                return;
            } catch (Exception e) { if (why.length() > 0) why.append("; "); why.append(explain(href, e)); }
        }
        throw new Exception("the Croatian pack could not be downloaded: " + why);
    }
    static String explain(String href, Exception e) {
        String host; try { host = new URL(href).getHost(); } catch (Exception x) { host = href; }
        if (e instanceof java.net.UnknownHostException)
            return host + " could not be found (the phone's DNS: check the internet, Private DNS and any VPN such as NullCloud; the address needs no www)";
        if (e instanceof java.net.SocketTimeoutException) return host + " did not answer in time";
        if (e instanceof javax.net.ssl.SSLException) return host + " refused a secure connection (a VPN or proxy in the way?)";
        return host + ": " + e.getMessage();
    }
    void fetchOne(String href, String sha, long size, File to, long before, long total, Progress progress) throws Exception {
        if (!net.test(href)) throw new Exception("the internet is off for Core: Core › Health switches it on, or ask Aurora");
        HttpURLConnection c = (HttpURLConnection) new URL(href).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        c.setRequestProperty("User-Agent", "MeridianCore");
        int code = c.getResponseCode();
        if (code != 200) { c.disconnect(); throw new Exception("HTTP " + code); }
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        long n = 0;
        try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[65536];
            int r;
            while ((r = in.read(buf)) > 0) {
                n += r;
                if (n > size) throw new Exception("a file of the Croatian pack is larger than it should be");
                md.update(buf, 0, r);
                out.write(buf, 0, r);
                if (progress != null) progress.at(before + n, total);
            }
        } finally {
            c.disconnect();
        }
        if (n != size || !hex(md.digest()).equals(sha)) throw new Exception("a file of the Croatian pack did not match its checksum, so it was not used");
    }

    /** GitHub's LFS API: the download address of one object (public repository, no account). */
    String lfsHref(String sha, long size) throws Exception {
        String api = "https://github.com/" + REPO + ".git/info/lfs/objects/batch";
        if (!net.test(api)) throw new Exception("internet off");
        HttpURLConnection c = (HttpURLConnection) new URL(api).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(30000);
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setRequestProperty("Accept", "application/vnd.git-lfs+json");
        c.setRequestProperty("Content-Type", "application/vnd.git-lfs+json");
        Map<String, Object> obj = new LinkedHashMap<>(); obj.put("oid", sha); obj.put("size", (double) size);
        Map<String, Object> req = new LinkedHashMap<>(); req.put("operation", "download"); req.put("transfers", java.util.Arrays.asList("basic")); req.put("objects", java.util.Arrays.asList(obj));
        String body = Json.json(req);
        try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
        try (InputStream in = c.getInputStream()) {
            Map<?, ?> r = (Map<?, ?>) Json.parse(new String(readAll(in, 65536), StandardCharsets.UTF_8));
            Map<?, ?> a = (Map<?, ?>) ((Map<?, ?>) ((Map<?, ?>) ((List<?>) r.get("objects")).get(0)).get("actions")).get("download");
            String href = String.valueOf(a.get("href"));
            return href.startsWith("https://") ? href : null;
        } finally {
            c.disconnect();
        }
    }

    static void unpack(File gz, File out) throws Exception {
        File tmp = new File(out.getPath() + ".part");
        try (InputStream in = new GZIPInputStream(new FileInputStream(gz), 65536); OutputStream o = new FileOutputStream(tmp)) {
            byte[] buf = new byte[65536];
            int r;
            while ((r = in.read(buf)) > 0) o.write(buf, 0, r);
        }
        if (!tmp.renameTo(out)) { tmp.delete(); throw new Exception("the Croatian pack could not be saved"); }
    }

    static byte[] readAll(InputStream in, int max) throws Exception {
        java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int r;
        while ((r = in.read(buf)) > 0 && b.size() < max) b.write(buf, 0, r);
        return b.toByteArray();
    }

    static String hex(byte[] d) {
        StringBuilder s = new StringBuilder();
        for (byte x : d) s.append(String.format(Locale.ROOT, "%02x", x));
        return s.toString();
    }

    /** Removes the pack (and any half-downloaded file). */
    public void delete() { rm(root); }

    static void rm(File f) {
        File[] k = f.listFiles();
        if (k != null) for (File x : k) rm(x);
        f.delete();
    }
}
