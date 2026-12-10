package meridian.update.setup;

import java.util.ArrayList;
import java.util.List;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The inventory `meridian-setup.sh --check` prints on its last line. One parser. */
public final class Inventory {
    public final int schema;
    public final String bundle;
    public final List<Item> items;
    public final List<Old> old;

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
            return new Inventory(o.getInt("schema"), o.isNull("bundle") ? null : o.getString("bundle"), items, old);
        } catch (JSONException e) { throw new IllegalArgumentException(e.getMessage()); }
    }

    static String str(JSONObject o, String k) throws JSONException {
        return !o.has(k) || o.isNull(k) ? null : o.getString(k);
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
}
