package meridian.update.setup;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import meridian.bus.ports.Ports;

/** The inventory `meridian-setup.sh --check` prints on its last line. One parser, and the steps the page shows. */
public final class Inventory {
    /** Upstream llama.cpp commit reviewed for this setup bundle (2026-12-10). */
    public static final String LLAMA_REPO = "https://github.com/ggml-org/llama.cpp";
    public static final String LLAMA_REF = "9aeaa889c6f6b1bb8073a4788c76b139de9229eb";

    public final int schema;
    public final String bundle;
    public final List<Item> items;
    public final List<Old> old;
    /** the Coder's optional tools (tool:binutils, tool:radare2, tool:openjdk-21, tool:clang, tool:make, tool:jadx): ok or
     *  absent; never in needs() or ready(), so a phone without them is still set up */
    public final List<Item> tools = new ArrayList<>();
    /** true when the inventory JSON contained a "tools" key (even if empty). False for legacy inventories. */
    public boolean toolsChecked = false;
    /** what the packages still to install would download, in bytes, as apt measured it; null when apt could not say */
    public Long download;

    public static final class Item {
        public final String id, state, have, want, file, sha;
        public final Integer cards, of;
        Item(String id, String state, String have, String want, String file, String sha, Integer cards, Integer of) {
            this.id = id; this.state = state; this.have = have; this.want = want; this.file = file; this.sha = sha; this.cards = cards; this.of = of;
        }
    }

    public static final class Old {
        public final String path, what;
        public final long bytes;
        Old(String path, String what, long bytes) { this.path = path; this.what = what; this.bytes = bytes; }
    }

    /** one setup step, in plain words, from one inventory item */
    public static final class Step {
        public final String id, state, words;
        Step(String id, String state, String words) { this.id = id; this.state = state; this.words = words; }
    }

    Inventory(int schema, String bundle, List<Item> items, List<Old> old) {
        this.schema = schema; this.bundle = bundle; this.items = items; this.old = old;
    }

    public static Inventory parse(String json) {
        try {
            JSONObject o = new JSONObject(json);
            List<Item> items = new ArrayList<>();
            JSONArray a = o.optJSONArray("items");
            if (a != null) for (int i = 0; i < a.length(); i++) {
                JSONObject x = a.getJSONObject(i);
                items.add(new Item(x.getString("id"), x.getString("state"), str(x, "have"), str(x, "want"), str(x, "file"), str(x, "sha"),
                    x.has("cards") && !x.isNull("cards") ? x.getInt("cards") : null,
                    x.has("of") && !x.isNull("of") ? x.getInt("of") : null));
            }
            List<Old> old = new ArrayList<>();
            JSONArray b = o.optJSONArray("old");
            if (b != null) for (int i = 0; i < b.length(); i++) {
                JSONObject x = b.getJSONObject(i);
                old.add(new Old(x.getString("path"), x.getString("what"), x.getLong("bytes")));
            }
            Inventory inv = new Inventory(o.getInt("schema"), o.isNull("bundle") ? null : o.getString("bundle"), items, old);
            inv.download = o.has("download") && !o.isNull("download") ? Long.valueOf(o.getLong("download")) : null;
            JSONArray t = o.optJSONArray("tools");
            inv.toolsChecked = o.has("tools");
            if (t != null) for (int i = 0; i < t.length(); i++) {
                JSONObject x = t.getJSONObject(i);
                inv.tools.add(new Item(x.getString("id"), x.getString("state"), str(x, "have"), null, null, null, null, null));
            }
            return inv;
        } catch (JSONException e) { throw new IllegalArgumentException(e.getMessage()); }
    }

    static String str(JSONObject o, String k) throws JSONException {
        return !o.has(k) || o.isNull(k) ? null : o.getString(k);
    }

    /**
     * The look as one Termux job: want in a file of its own, then the script with --check. It was handed over as
     * set -- --check <(cat ...), and bash closes such a pipe when the next command starts: the script then read no want, and
     * the inventory had no models, no servers and no cards, so setup never knew the search model was on the phone.
     */
    public static String checkJob(String want, String script) {
        return "MERIDIAN_LOOK=$(mktemp \"${TMPDIR:-${PREFIX:-}/tmp}/meridian-want.XXXXXX\") || exit 1\ntrap 'rm -f \"$MERIDIAN_LOOK\"' EXIT\n"
            + "cat > \"$MERIDIAN_LOOK\" <<'MERIDIAN_WANT'\n" + want + "MERIDIAN_WANT\nset -- --check \"$MERIDIAN_LOOK\"\n" + script;
    }

    /** the newest seal a setup run named ("SEAL <sha256>" on a line of its own), "" when it named none */
    public static String seal(String text) {
        String s = "";
        for (String l : String.valueOf(text).split("\n")) if (l.trim().matches("SEAL [0-9a-f]{64}")) s = l.trim().substring(5);
        return s;
    }
    /** --sealed's answer: the official files that are not as Setup left them; null when it did not answer */
    public static List<String> changed(String text) {
        List<String> out = new ArrayList<>(); boolean said = false;
        for (String l : String.valueOf(text).split("\n")) { l = l.trim(); if (l.equals("SEALED")) said = true; else if (l.startsWith("CHANGED ")) { said = true; out.add(l.substring(8).equals("seal") ? "the seal itself" : l.substring(8)); } }
        return said ? out : null;
    }

    /** the last line of a setup run, which is the inventory */
    public static Inventory fromOutput(String text) {
        String last = "";
        for (String line : String.valueOf(text).split("\n")) if (!line.isBlank()) last = line;
        return parse(last);
    }

    public Item item(String id) {
        for (Item i : items) if (id.equals(i.id)) return i;
        return null;
    }

    /** every item, ok or not, as the page lists it */
    public List<Step> steps() { return steps(Map.of()); }

    /** the steps with each package's plain words in front (packages.json beside the setup script) */
    public List<Step> steps(Map<String, String> plain) {
        List<Step> out = new ArrayList<>();
        for (Item i : items) {
            String p = i.id != null && i.id.startsWith("pkg:") ? plain.get(i.id.substring(4)) : "termux:api".equals(i.id) ? plain.get("termux-api") : null;
            out.add(new Step(i.id, i.state, p == null ? words(i) : p + ". " + words(i)));
        }
        return out;
    }

    /** the Coder's optional tools with their plain words (packages.json), as the page and the report list them */
    public List<Step> toolSteps(Map<String, String> plain) {
        List<Step> out = new ArrayList<>();
        for (Item i : tools) {
            String id = i.id.startsWith("tool:") ? i.id.substring(5) : i.id, p = "jadx".equals(id) ? "jadx: turns an APK, JAR or DEX back into Java sources (the Coder fetches it from github.com/skylot/jadx on its first decompile)" : plain.get(id);
            out.add(new Step(i.id, i.state, (p == null ? id : p) + ("ok".equals(i.state) ? have(i) : "")));
        }
        return out;
    }

    /** what is on the phone now, one line a part, for the setup report: the parts setup installs, then the optional tools */
    public String summary(Map<String, String> plain) {
        StringBuilder b = new StringBuilder();
        int ok = 0, all = 0;
        for (Step st : steps(plain)) { all++; if ("ok".equals(st.state)) ok++; b.append("  ").append(pad(st.state)).append(st.id).append(" · ").append(st.words).append('\n'); }
        StringBuilder t = new StringBuilder();
        for (Step st : toolSteps(plain)) t.append("  ").append(pad(st.state)).append(st.id).append(" · ").append(st.words).append('\n');
        return ok + " of " + all + " parts ok" + (download != null && download > 0 ? " · still to download: " + (download / 1_000_000) + " MB" : "") + "\n" + b
            + (t.length() > 0 ? "The Coder's optional tools (asked for first; Core's Setup screen installs them in one tap):\n" + t : "");
    }
    static String pad(String s) { String x = s == null ? "" : s; StringBuilder b = new StringBuilder(x); while (b.length() < 9) b.append(' '); return b.toString(); }

    /** packages.json: every package's plain words (the setup list and the ones added only when needed) */
    public static Map<String, String> plain(String packagesJson) {
        Map<String, String> m = new LinkedHashMap<>();
        if (packagesJson == null) return m;
        try {
            JSONObject o = new JSONObject(packagesJson);
            for (String part : new String[] { "setup", "build_tools", "when_needed" }) {
                JSONObject x = o.optJSONObject(part);
                if (x == null) continue;
                for (java.util.Iterator<String> k = x.keys(); k.hasNext(); ) { String n = k.next(); m.put(n, x.getString(n)); }
            }
        } catch (JSONException e) { return m; }
        return m;
    }

    /** missing, bad or old: what setup still has to do. A partial index and a search that is down are not these. */
    public List<String> needs() {
        List<String> out = new ArrayList<>();
        for (Item i : items) if ("missing".equals(i.state) || "bad".equals(i.state) || "old".equals(i.state)) out.add(i.id);
        return out;
    }

    /** nothing to install: this bundle is the one installed, and every item is ok */
    public boolean ready(String wantBundle) {
        if (wantBundle == null || !wantBundle.equals(bundle) || items.isEmpty()) return false;
        for (Item i : items) if (!"ok".equals(i.state) && !RUNS.equals(i.id) && !String.valueOf(i.id).startsWith("portmodel:")) return false;
        return true;
    }   /* a port's model is the owner's choice: its absence is his to know (care/health), and no setup brings it */
    /** what this setup would fetch from the internet; false: all of it is here, so it needs no Wi-Fi and asks nothing.
     *  The search index and the engine scripts are made on the phone. */
    public boolean downloads() {
        for (Item i : items) {
            if ("ok".equals(i.state) || "optional".equals(i.state) || i.id == null) continue;
            if (i.id.startsWith("pkg:") || "termux:api".equals(i.id) || i.id.startsWith("model:") || i.id.startsWith("bin:")) return true;
        }
        return false;
    }
    /** whether the search server answers at this moment: it sleeps after a restart, and that is nothing setup has to install */
    public static final String RUNS = "search:up";
    /** pkg install's own list at the end of a job ("HAVE name", "MISSING name"): what of names is not there. No answer: all of it */
    public static List<String> missing(String names, String said) {
        List<String> out = new ArrayList<>(), lines = java.util.Arrays.asList((said == null ? "" : said).split("\\r?\\n"));
        for (String n : names.trim().split(" +")) if (!lines.contains("HAVE " + n)) out.add(n);
        return out;
    }

    /**
     * What this Core brings, one fact a line, for `meridian-setup.sh --check`. Ports are read from the one table.
     * The search index is not a llama server, so it is not a bin. Package versions are empty: any installed one is ok.
     * A port whose build recipe is on disk (`ports/PORT/conf/build.env`, or `../../ports` from this station) names that
     * recipe's checksum on its bin line and the recipe itself on a cmake line. The setup script holds neither.
     */
    public static String want(String manifestJson, String bundle) {
        return want(manifestJson, bundle, recipesFromDisk(), enginesText());
    }

    /** the same list, with each port's build recipe (the text of its build.env) supplied by the caller */
    public static String want(String manifestJson, String bundle, Map<String, String> recipes) {
        return want(manifestJson, bundle, recipes, enginesText());
    }

    /** the same list; enginesJson is update/setup/conf/engines.json (on the phone, the asset of that file) */
    public static String want(String manifestJson, String bundle, Map<String, String> recipes, String enginesJson) {
        JSONObject engines = enginesObject(enginesJson);
        StringBuilder b = new StringBuilder();
        b.append("bundle ").append(bundle).append('\n');
        for (String p : new String[] { "llama-cpp", "python", "nodejs", "npm", "curl", "util-linux",
            "git", "unzip", "rsync", "libpopt", "openssl-tool", "openssl", "vulkan-loader-android" }) b.append("pkg ").append(p).append('\n');
        try {
            JSONObject m = new JSONObject(manifestJson == null || manifestJson.isEmpty() ? "{}" : manifestJson);
            JSONArray emb = m.optJSONArray("embedding");
            if (emb != null) for (int i = 0; i < emb.length(); i++) {
                JSONObject f = emb.optJSONObject(i);
                if (f == null || f.optString("name").isEmpty()) continue;
                b.append("model embedding ").append(f.optString("name")).append(' ').append(f.optString("sha")).append(' ').append(f.optLong("size")).append('\n');
            }
        } catch (JSONException e) { throw new IllegalArgumentException(e.getMessage()); }
        for (String[] row : Ports.MODELS) {
            if ("search".equals(row[1])) continue;
            String text = recipes == null ? "" : recipes.getOrDefault(row[0], "");
            text = text.trim().replaceAll("\\s+", " ");
            if (text.isEmpty()) b.append("bin ").append(row[0]).append('\n');
            else {
                String sha = recipeSha(text, row[0], engines);
                b.append("bin ").append(row[0]).append(' ').append(sha).append('\n');
                b.append("cmake ").append(row[0]).append(' ').append(sha).append(' ').append(text);
                if (text.startsWith("prebuilt")) {
                    JSONObject e = engines == null ? null : engines.optJSONObject(row[0]);
                    String url = e == null ? "" : e.optString("url");
                    String esha = e == null ? "" : e.optString("sha256");
                    if (esha.isEmpty()) esha = "-";
                    if (!url.isEmpty()) b.append(' ').append(url).append(' ').append(esha).append(' ').append(e == null ? 0 : e.optLong("bytes"));
                }
                b.append('\n');
            }
        }
        boolean sourceBuild = false;
        if (recipes != null) for (String[] row : Ports.MODELS) {
            String text = recipes.getOrDefault(row[0], "").trim();
            if (text.startsWith("source ")) { sourceBuild = true; break; }
        }
        if (sourceBuild) b.append("source ").append(LLAMA_REPO).append(' ').append(LLAMA_REF).append('\n');
        int search = Ports.model("search");
        if (search > 0) b.append("search 0 ").append(search).append('\n');
        return b.toString();
    }

    /** the build recipes beside this tree: `ports/PORT/conf/build.env`, found from the repo root or from this station */
    static Map<String, String> recipesFromDisk() {
        Map<String, String> m = new LinkedHashMap<>();
        Path root = Path.of("ports");
        if (!Files.isDirectory(root)) root = Path.of("../../ports");
        if (!Files.isDirectory(root)) return m;
        for (String[] row : Ports.MODELS) {
            if ("search".equals(row[1])) continue;
            Path f = root.resolve(row[0]).resolve("conf").resolve("build.env");
            try {
                if (Files.isRegularFile(f)) {
                    String text = Files.readString(f).trim();
                    if (!text.isEmpty()) m.put(row[0], text);
                }
            } catch (Exception ignored) { }
        }
        return m;
    }

    /** What a finished setup still owes: the model servers it could not install, with the reason it gave; "" when all are there.
     *  The script goes on past them, so its end alone does not say so: "done" stood beside seven servers that were missing. */
    public static String notBuilt(String text) {
        String ports = "", why = "";
        for (String l : (text == null ? "" : text).split("\n")) {
            l = l.trim();
            if (l.startsWith("NOTE these model servers did not build:")) { ports = l.substring(l.indexOf(':') + 1).trim(); int dot = ports.indexOf('.'); if (dot >= 0) ports = ports.substring(0, dot).trim(); }
            else if (l.startsWith("NOTE ") && why.isEmpty()) why = l.substring(5).trim();
        }
        return ports.isEmpty() ? "" : "These model servers are not installed: " + ports.replaceAll("\\s+", ", ") + "." + (why.isEmpty() ? "" : " " + why) + " Everything else is.";
    }

    /** The source revision is part of a source recipe, and the package checksum is part of a prebuilt one. */
    static String recipeSha(String text) {
        return recipeSha(text, portForRecipe(text), enginesObject(enginesText()));
    }

    static String recipeSha(String text, String port, JSONObject engines) {
        String normalized = text == null ? "" : text.trim().replaceAll("\\s+", " ");
        if (normalized.startsWith("source ")) return sha256(normalized + "\\nsource " + LLAMA_REPO + " " + LLAMA_REF);
        if (normalized.startsWith("prebuilt")) return sha256(normalized + "\\nengine " + engineStamp(port, engines));
        return sha256(normalized);
    }

    /** sha256, llamaRef and bytes of this port's package, so a new engine makes the port old */
    static String engineStamp(String port, JSONObject engines) {
        JSONObject e = engines == null || port == null ? null : engines.optJSONObject(port);
        if (e == null) return "  0";
        return e.optString("sha256") + " " + e.optString("llamaRef") + " " + e.optLong("bytes");
    }

    /** a port whose build.env is this text, so recipeSha(text) matches the stamp want() writes for that package */
    static String portForRecipe(String text) {
        String normalized = text == null ? "" : text.trim().replaceAll("\\s+", " ");
        for (Map.Entry<String, String> e : recipesFromDisk().entrySet()) {
            String t = e.getValue() == null ? "" : e.getValue().trim().replaceAll("\\s+", " ");
            if (t.equals(normalized)) return e.getKey();
        }
        return "";
    }

    static String enginesText() {
        for (String p : new String[] { "conf/engines.json", "../../update/setup/conf/engines.json" }) {
            try {
                Path f = Path.of(p);
                if (Files.isRegularFile(f)) return Files.readString(f);
            } catch (Exception ignored) { }
        }
        return "";
    }

    /** LiteRT-LM's Android wheel (its port has no package of ours), as PyPI gives it for 0.20.1 */
    static final long LITERT_BYTES = 7_900_000L;
    /** what the ready-built servers of these ports take to download: ports that share a package fetch it once */
    public static long serverBytes(String enginesJson, java.util.Collection<String> ports) {
        JSONObject e = enginesObject(enginesJson); java.util.Set<String> seen = new java.util.HashSet<>(); long all = 0;
        for (String p : ports) {
            JSONObject o = e.optJSONObject(p);
            if (o == null) all += LITERT_BYTES; else if (seen.add(o.optString("sha256"))) all += o.optLong("bytes");
        }
        return all;
    }

    static JSONObject enginesObject(String json) {
        if (json == null || json.isBlank()) return new JSONObject();
        try { return new JSONObject(json); }
        catch (JSONException e) { return new JSONObject(); }
    }

    static String sha256(String text) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder();
            for (byte x : d) b.append(String.format("%02x", x));
            return b.toString();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    static String words(Item i) {
        String id = i.id == null ? "" : i.id;
        if (id.startsWith("pkg:")) {
            String name = id.substring(4);
            if ("ok".equals(i.state)) return name + " is installed" + have(i) + ".";
            if ("old".equals(i.state)) return name + " is " + blank(i.have, "missing") + "; this Core wants " + blank(i.want, "another version") + ".";
            return name + " is not installed.";
        }
        if ("termux:api".equals(id)) return "ok".equals(i.state) ? "Termux:API is installed." : "Termux:API is not installed.";
        if (id.startsWith("model:")) {
            String name = i.file == null || i.file.isEmpty() ? id.substring(6) : i.file;
            if ("ok".equals(i.state)) return name + " matches its checksum.";
            if ("partial".equals(i.sha)) return name + " is only partly downloaded.";
            if ("missing".equals(i.state)) return name + " is not on the phone.";
            return name + " does not match its checksum.";
        }
        if (id.startsWith("bin:")) {
            String what = buildName(id.substring(4));
            if ("ok".equals(i.state)) return what + " is installed.";
            if ("old".equals(i.state)) return what + " is out of date.";
            return what + " is not installed.";
        }
        if ("search:index".equals(id)) {
            int cards = i.cards == null ? 0 : i.cards, of = i.of == null ? 0 : i.of;
            if ("ok".equals(i.state)) return "The search index is ready (" + cards + " of " + of + " cards).";
            if ("partial".equals(i.state)) return "The search index is half built (" + cards + " of " + of + " cards).";
            return "The search index is not built yet.";
        }
        if (id.startsWith("portmodel:")) {
            String port = id.substring(10), file = i.file == null || i.file.isEmpty() ? "its model" : i.file.replaceAll(".*/", "");
            String who = buildName(port).replaceFirst("^The (.*) build$", "$1").replaceFirst("^A model server$", "Port");
            return who + " (" + port + "): " + file + ("ok".equals(i.state) ? " is on the phone." : "optional".equals(i.state) ? " can be downloaded; Meridian works without it." : " is not on the phone.");
        }
        if ("search:up".equals(id)) return "ok".equals(i.state) ? "Search answers." : "Search does not answer.";
        if ("engine:cpu".equals(id)) return "This phone's CPU cannot run the ready-built engine, so setup used Termux's llama-server instead.";
        if ("engine:learn-merge".equals(id)) return "ok".equals(i.state) ? "The daily learning merge is installed."
            : "The daily learning merge is not installed, so what the apps learn is not added to the training data.";
        if ("seal:files".equals(id)) return "ok".equals(i.state) ? "Meridian's own files in Termux are as Setup left them."
            : "Something other than Setup changed Meridian's own files in Termux (" + ("seal".equals(i.file) ? "the seal itself" : blank(i.file, "a file")) + "); Setup puts the originals back.";
        return id + " is " + blank(i.state, "unknown") + ".";
    }

    static String have(Item i) { return i.have == null || i.have.isEmpty() ? "" : " (" + i.have + ")"; }
    static String blank(String s, String d) { return s == null || s.isEmpty() ? d : s; }

    static String buildName(String port) {
        try {
            String n = Ports.nameOf(Integer.parseInt(port));
            if (n != null && !n.isEmpty()) return "The " + n + " build";
        } catch (NumberFormatException ignored) { }
        return "A model server";
    }
}
