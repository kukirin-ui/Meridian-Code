package meridian.library.vectors;

import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import meridian.kernel.json.Json;

/**
 * The library's vector store: one int8 vector per fix card with its scale, made by Core's embedding model, and the cards
 * closest to a question's vector (cosine 0.55 or more, best first). The question's vector comes from the embedding port;
 * this station only reads the store and compares. From meridian-knowledge.js (decodeVectors, vectorSearch).
 *   file: a JSON header {model, dim, n, pack}, then one line per card: id TAB scale TAB base64 of dim signed bytes
 *   cosine = sum(q[j] * v[j] * scale) / |q|   (the stored vectors are unit length once scaled)
 */
public final class Vectors {
    public final String model, pack;
    public final int dim, n;
    public final List<String> ids = new ArrayList<>();
    public final byte[] vec;
    public final float[] scale;

    private static final Pattern NUM = Pattern.compile("^\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?$", Pattern.CASE_INSENSITIVE),
        B64 = Pattern.compile("^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$");

    @SuppressWarnings("unchecked")
    public Vectors(String text) {
        List<String> lines = new ArrayList<>();
        for (String l : (text == null ? "" : text).replace("\r", "").split("\n", -1)) lines.add(l);
        if (lines.get(lines.size() - 1).isEmpty()) lines.remove(lines.size() - 1);
        Object ho = Json.parse(lines.isEmpty() ? "{}" : lines.remove(0));
        Map<String, Object> h = ho instanceof Map ? (Map<String, Object>) ho : null;
        if (h == null || !truthy(h.get("model")) || !truthy(h.get("pack")) || !whole(h.get("dim")) || !whole(h.get("n")))
            throw new IllegalArgumentException("vector store header mismatch");
        dim = (int) (double) (Double) h.get("dim"); n = (int) (double) (Double) h.get("n");
        if (dim < 1 || dim > 4096 || n < 1 || n != lines.size()) throw new IllegalArgumentException("vector store header mismatch");
        model = String.valueOf(h.get("model")); pack = String.valueOf(h.get("pack"));
        vec = new byte[n * dim]; scale = new float[n];
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < n; i++) {
            String[] p = lines.get(i).split("\t", -1);
            if (p.length != 3 || p[0].isEmpty() || seen.contains(p[0]) || !NUM.matcher(p[1]).matches()) throw new IllegalArgumentException("invalid vector row " + i);
            seen.add(p[0]);
            float sc = (float) Double.parseDouble(p[1]);
            if (!Float.isFinite(sc) || sc <= 0) throw new IllegalArgumentException("invalid vector scale " + i);
            if (!B64.matcher(p[2]).matches()) throw new IllegalArgumentException("invalid base64 row " + i);
            byte[] bin = Base64.getDecoder().decode(p[2]);
            if (bin.length != dim) throw new IllegalArgumentException("vector row dimension mismatch");
            ids.add(p[0]); scale[i] = sc;
            System.arraycopy(bin, 0, vec, i * dim, dim);
        }
    }

    /** one card close to the question */
    public static final class Near {
        public final String id; public final double cosine;
        Near(String id, double cosine) { this.id = id; this.cosine = cosine; }
    }

    /** the cards closest to q (only those the caller accepts as fix cards), cosine >= 0.55, best first, at most limit (10) */
    public List<Near> nearest(double[] q, int limit, java.util.function.Predicate<String> isFix) {
        List<Near> out = new ArrayList<>();
        if (q == null || q.length != dim) return out;
        double norm = 0;
        for (int z = 0; z < dim; z++) { if (!Double.isFinite(q[z])) return out; norm += q[z] * q[z]; }
        norm = Math.sqrt(norm);
        if (norm == 0) return out;
        for (int i = 0; i < n; i++) {
            if (!isFix.test(ids.get(i))) continue;
            double dot = 0; int off = i * dim; double sc = scale[i];
            for (int j = 0; j < dim; j++) dot += q[j] * vec[off + j] * sc;
            double cosine = dot / norm;
            if (Double.isFinite(cosine) && cosine >= 0.55) out.add(new Near(ids.get(i), Math.min(1, cosine)));
        }
        out.sort((a, b) -> Double.compare(b.cosine, a.cosine));
        return new ArrayList<>(out.subList(0, Math.min(limit == 0 ? 10 : limit, out.size())));
    }

    private static boolean truthy(Object v) { return v != null && !Boolean.FALSE.equals(v) && !"".equals(v) && !(v instanceof Double && ((Double) v == 0 || ((Double) v).isNaN())); }
    private static boolean whole(Object v) { return v instanceof Double && (Double) v == Math.rint((Double) v) && !((Double) v).isInfinite(); }
}
