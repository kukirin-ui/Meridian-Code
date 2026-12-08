package meridian.engine.modelstore;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.kernel.json.Json;

/**
 * Hugging Face search and file lists for the page (hfSearch, hfFiles), written in Java from the old Chat shell's smali
 * (the obfuscated package a: g.n, f, h, j, l, m, e, g, p, q, b, k; the classes e, f, c, d; the runnables J and K).
 * Behaviour and words kept: GGUF repositories by downloads, split files grouped into one model, mmproj files left out,
 * the old size label (fits / tight / too_big) and the first fitting file of the preferred quants marked recommended.
 * The download (hfDownload) is not carried over: no page calls it.
 */
public final class HfClient {
    private HfClient() { }

    public static final String BASE = "https://huggingface.co/";

    static final Pattern REPO = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._-]{0,95}/[A-Za-z0-9][A-Za-z0-9._-]{0,95}$");
    static final Pattern QUANT = Pattern.compile("(?i)(?:^|[^A-Za-z0-9])(IQ[1-4]_[A-Z0-9_]*?|Q[2-8]_[0-9KSMLX_]*?|Q[2-8]_[0-9]|BF16|F16|F32|FP16)(?=[.-]|$)");
    static final Pattern SPLIT = Pattern.compile("(?i)-\\d{5}-of-\\d{5}\\.gguf$");
    /** the old order of preference for the recommended file */
    static final String[] PREFERRED = { "Q4_K_M", "Q4_K_S", "IQ4_XS", "Q4_0", "IQ4_NL", "Q5_K_M", "Q5_K_S", "Q3_K_M", "Q6_K", "Q8_0" };

    /** e: one GGUF file, or a split model (its parts in order) */
    public static final class File1 {
        public final String repo, path, sha256, quant; public final long bytes; public final boolean split;
        public int parts = 1; public final List<File1> partFiles = new ArrayList<>(); public String fit = "fits"; public boolean recommended;
        File1(long bytes, String repo, String path, String sha) {
            this.repo = repo; this.path = path; this.bytes = bytes; this.sha256 = sha == null ? "" : sha;
            this.quant = quant(path); this.split = SPLIT.matcher(path).find();
        }
        public String page(String base) { return base + repo + "/blob/main/" + encodePath(path); }
        /** c */
        public Map<String, Object> json(String base) {
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("repo", repo); o.put("path", path); o.put("name", fileName(path)); o.put("bytes", bytes); o.put("sha256", sha256);
            o.put("quant", quant); o.put("split", split); o.put("parts", parts); o.put("fit", fit); o.put("recommended", recommended); o.put("page", page(BASE));
            if (!partFiles.isEmpty()) {
                List<Object> a = new ArrayList<>();
                for (File1 p : partFiles) { Map<String, Object> x = new LinkedHashMap<>(); x.put("path", p.path); x.put("bytes", p.bytes); x.put("sha256", p.sha256); a.add(x); }
                o.put("partFiles", a);
            }
            return o;
        }
    }

    /* ---------------------------------------------------------------- the small rules */

    /** q */
    public static boolean repo(String r) { return r != null && REPO.matcher(r).matches(); }

    /** p: a relative .gguf path without "..", "." or empty parts, at most 300 characters */
    public static boolean ggufPath(String p) {
        if (p == null || p.isEmpty() || p.length() > 300 || p.startsWith("/") || p.contains("\\")) return false;
        for (String s : p.split("/")) if (s.isEmpty() || s.equals("..") || s.equals(".")) return false;
        return p.toLowerCase(Locale.US).endsWith(".gguf");
    }

    /** l: the last quant name in the path, upper case, FP16 as F16; "unknown" when none */
    public static String quant(String path) {
        Matcher m = QUANT.matcher(path); String q = null;
        while (m.find()) q = m.group(1);
        return q == null ? "unknown" : q.toUpperCase(Locale.US).replace("FP16", "F16");
    }

    /** m: the file name as kept on the phone */
    public static String fileName(String path) {
        String n = path.substring(path.lastIndexOf('/') + 1).replaceAll("[^A-Za-z0-9._-]", "_");
        return n.startsWith(".") ? "_".concat(n) : n;
    }

    /** e: each part of the path URL-encoded, spaces as %20 */
    public static String encodePath(String p) {
        StringBuilder b = new StringBuilder();
        for (String s : p.split("/")) {
            if (b.length() > 0) b.append('/');
            try { b.append(URLEncoder.encode(s, "UTF-8").replace("+", "%20")); } catch (Exception e) { b.append(s); }
        }
        return b.toString();
    }

    /** g: the old label: need = size x 1.1 + 350 MiB against 55 % (fits) and 80 % (tight) of the phone's RAM */
    public static String fit(long bytes, long ram) {
        if (ram <= 0) return "tight";
        double need = bytes * 1.1 + 3.670016E8;
        if (need <= 0.55 * ram) return "fits";
        if (need <= 0.8 * ram) return "tight";
        return "too_big";
    }

    /* ---------------------------------------------------------------- the calls */

    /** n: GGUF repositories for a search, most downloaded first (30), private ones left out */
    @SuppressWarnings("unchecked")
    public static List<Map<String, Object>> search(String base, String q, String token) throws IOException {
        q = q == null ? "" : q.trim();
        if (q.length() > 100) q = q.substring(0, 100);
        String url = base + "api/models?filter=gguf&sort=downloads&direction=-1&limit=" + Math.max(1, Math.min(30, 50)) + (q.isEmpty() ? "" : "&search=" + URLEncoder.encode(q, "UTF-8"));
        Object a = Json.parse(get(url, token));
        if (!(a instanceof List)) throw new IOException("not a list");
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object x : (List<Object>) a) {
            Map<String, Object> m = (Map<String, Object>) x;
            String id = str(m.get("id"), str(m.get("modelId"), ""));
            if (!repo(id) || Boolean.TRUE.equals(m.get("private"))) continue;
            Object g = m.get("gated");
            boolean gated = g instanceof Boolean ? (Boolean) g : g instanceof String && !"false".equals(g);
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("id", id); r.put("downloads", num(m.get("downloads"))); r.put("likes", num(m.get("likes"))); r.put("gated", gated); r.put("page", "https://huggingface.co/" + id);
            out.add(r);
        }
        return out;
    }

    /** f: the repository's GGUF files (splits grouped), with the size label and the recommended one */
    @SuppressWarnings("unchecked")
    public static List<File1> files(String base, String repo, String token, long ram) throws IOException {
        if (!repo(repo)) throw new IllegalArgumentException("Bad repository name");
        Object a = Json.parse(get(base + "api/models/" + repo + "/tree/main?recursive=true", token));
        if (!(a instanceof List)) throw new IOException("not a list");
        List<File1> all = new ArrayList<>();
        for (Object x : (List<Object>) a) {
            Map<String, Object> m = (Map<String, Object>) x;
            String path = str(m.get("path"), "");
            if (!"file".equals(m.get("type")) || !ggufPath(path)) continue;
            Map<String, Object> lfs = m.get("lfs") instanceof Map ? (Map<String, Object>) m.get("lfs") : null;
            long size = num(m.get("size"));
            if (lfs != null && lfs.containsKey("size")) size = num(lfs.get("size"));
            String oid = lfs != null ? str(lfs.get("oid"), "") : "";
            if (path.toLowerCase(Locale.US).contains("mmproj")) continue;
            all.add(new File1(size, repo, path, oid));
        }
        List<File1> out = new ArrayList<>();
        Map<String, File1> first = new LinkedHashMap<>(); Map<String, long[]> sum = new HashMap<>(); Map<String, List<File1>> parts = new HashMap<>();
        for (File1 f : all) {
            if (!f.split) { out.add(f); continue; }
            String key = SPLIT.matcher(f.path).replaceFirst("");
            long[] s = sum.computeIfAbsent(key, k -> new long[2]); s[0] += f.bytes; s[1]++;
            parts.computeIfAbsent(key, k -> new ArrayList<>()).add(f);
            File1 had = first.get(key);
            if (had == null || f.path.compareTo(had.path) < 0) first.put(key, f);
        }
        for (Map.Entry<String, File1> e : first.entrySet()) {
            File1 h = e.getValue(); long[] s = sum.get(e.getKey());
            File1 g = new File1(s[0], h.repo, h.path, h.sha256);
            g.parts = (int) s[1];
            List<File1> p = parts.get(e.getKey()); p.sort((x, y) -> x.path.compareTo(y.path));
            g.partFiles.addAll(p);
            out.add(g);
        }
        out.sort((x, y) -> Long.compare(x.bytes, y.bytes));
        for (File1 f : out) { f.fit = fit(f.bytes, ram); f.recommended = false; }
        outer:
        for (String q : PREFERRED) for (File1 f : out) if (!f.split && "fits".equals(f.fit) && q.equals(f.quant)) { f.recommended = true; break outer; }
        return out;
    }

    /** b: every part on the phone with its full size */
    public static boolean downloaded(File dir, File1 f) {
        List<File1> l = f.split ? f.partFiles : Collections.singletonList(f);
        if (l.isEmpty()) return false;
        for (File1 p : l) { File x = new File(dir, fileName(p.path)); if (!x.exists() || x.length() != p.bytes) return false; }
        return true;
    }

    /** k: bytes already on the phone, whole parts and .part files */
    public static long partial(File dir, File1 f) {
        long n = 0;
        for (File1 p : f.split ? f.partFiles : Collections.singletonList(f)) {
            File x = new File(dir, fileName(p.path));
            if (x.exists() && x.length() == p.bytes) { n += p.bytes; continue; }
            File part = new File(dir, fileName(p.path) + ".part");
            if (part.exists()) n += Math.min(part.length(), p.bytes);
        }
        return n;
    }

    /** the hf-files event's files: each file's JSON with downloaded and partialBytes */
    public static List<Object> filesJson(String base, List<File1> files, File dir) {
        List<Object> a = new ArrayList<>();
        for (File1 f : files) {
            Map<String, Object> o = f.json(base);
            boolean d = downloaded(dir, f);
            o.put("downloaded", d); o.put("partialBytes", d ? 0L : partial(dir, f));
            a.add(o);
        }
        return a;
    }

    /* ---------------------------------------------------------------- HTTP (h, j) */

    /** h: a GET as text, at most 8 MiB */
    static String get(String url, String token) throws IOException {
        HttpURLConnection c = open(-1, url, token, "GET");
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] b = new byte[0x4000]; int n;
            while ((n = in.read(b)) >= 0) { bo.write(b, 0, n); if (bo.size() > 0x800000) throw new IOException("Response too large"); }
            return bo.toString("UTF-8");
        } finally { c.disconnect(); }
    }

    /** j: https only (also after a redirect, at most 6), the token only to huggingface.co, the old error words */
    static HttpURLConnection open(long from, String url, String token, String method) throws IOException {
        for (int i = 0; i < 6; i++) {
            URL u = new URL(url);
            if (!"https".equals(u.getProtocol()) && !(TEST_HTTP && "http".equals(u.getProtocol()))) throw new IOException("Refusing non-HTTPS redirect");
            HttpURLConnection c = (HttpURLConnection) u.openConnection();
            c.setInstanceFollowRedirects(false); c.setRequestMethod(method);
            c.setConnectTimeout(20000); c.setReadTimeout(60000);
            c.setRequestProperty("User-Agent", "Meridian/1 (Android)");
            if (from > 0) c.setRequestProperty("Range", "bytes=" + from + "-");
            if (token != null && !token.isEmpty() && "huggingface.co".equalsIgnoreCase(u.getHost())) c.setRequestProperty("Authorization", "Bearer ".concat(token));
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = c.getHeaderField("Location"); c.disconnect();
                if (loc == null) throw new IOException("Redirect without location");
                url = new URL(u, loc).toString(); continue;
            }
            if (code == 401 || code == 403) { c.disconnect(); throw new IOException("Gated or private model (HTTP " + code + "): accept its licence on huggingface.co and add your token"); }
            if (code == 416) { c.disconnect(); throw new IOException("Server refused resume; delete the partial file and retry"); }
            if (code >= 400) { c.disconnect(); throw new IOException("HTTP " + code); }
            return c;
        }
        throw new IOException("Too many redirects");
    }

    /** only the tests set this: their stand-in server speaks plain http on 127.0.0.1 */
    static boolean TEST_HTTP = false;

    static String str(Object o, String d) { return o instanceof String ? (String) o : d; }
    static long num(Object o) { return o instanceof Number ? ((Number) o).longValue() : 0L; }
}
