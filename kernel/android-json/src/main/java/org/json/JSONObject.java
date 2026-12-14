package org.json;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** Android libcore's JSONObject (insertion order kept), for the JVM tests. */
public class JSONObject {
    private static final Double NEGATIVE_ZERO = -0d;

    public static final Object NULL = new Object() {
        @Override public boolean equals(Object o) { return o == this || o == null; }
        @Override public int hashCode() { return 0; }
        @Override public String toString() { return "null"; }
    };

    private final LinkedHashMap<String, Object> nameValuePairs;

    public JSONObject() { nameValuePairs = new LinkedHashMap<>(); }

    @SuppressWarnings("rawtypes")
    public JSONObject(Map copyFrom) {
        this();
        for (Object o : copyFrom.entrySet()) {
            Map.Entry e = (Map.Entry) o;
            String key = (String) e.getKey();
            if (key == null) throw new NullPointerException("key == null");
            nameValuePairs.put(key, wrap(e.getValue()));
        }
    }

    public JSONObject(JSONTokener readFrom) throws JSONException {
        Object object = readFrom.nextValue();
        if (object instanceof JSONObject) this.nameValuePairs = ((JSONObject) object).nameValuePairs;
        else throw JSON.typeMismatch(object, "JSONObject");
    }

    public JSONObject(String json) throws JSONException { this(new JSONTokener(json)); }

    public int length() { return nameValuePairs.size(); }

    public JSONObject put(String name, boolean value) throws JSONException { nameValuePairs.put(checkName(name), value); return this; }
    public JSONObject put(String name, double value) throws JSONException { nameValuePairs.put(checkName(name), JSON.checkDouble(value)); return this; }
    public JSONObject put(String name, int value) throws JSONException { nameValuePairs.put(checkName(name), value); return this; }
    public JSONObject put(String name, long value) throws JSONException { nameValuePairs.put(checkName(name), value); return this; }

    public JSONObject put(String name, Object value) throws JSONException {
        if (value == null) { nameValuePairs.remove(name); return this; }
        if (value instanceof Number) JSON.checkDouble(((Number) value).doubleValue());
        nameValuePairs.put(checkName(name), value);
        return this;
    }

    public JSONObject putOpt(String name, Object value) throws JSONException {
        if (name == null || value == null) return this;
        return put(name, value);
    }

    public JSONObject accumulate(String name, Object value) throws JSONException {
        Object current = nameValuePairs.get(checkName(name));
        if (current == null) return put(name, value);
        if (current instanceof JSONArray) ((JSONArray) current).put(value);
        else { JSONArray array = new JSONArray(); array.put(current); array.put(value); nameValuePairs.put(name, array); }
        return this;
    }

    String checkName(String name) throws JSONException {
        if (name == null) throw new JSONException("Names must be non-null");
        return name;
    }

    public Object remove(String name) { return nameValuePairs.remove(name); }
    public boolean isNull(String name) { Object value = nameValuePairs.get(name); return value == null || value == NULL; }
    public boolean has(String name) { return nameValuePairs.containsKey(name); }

    public Object get(String name) throws JSONException {
        Object result = nameValuePairs.get(name);
        if (result == null) throw new JSONException("No value for " + name);
        return result;
    }

    public Object opt(String name) { return nameValuePairs.get(name); }

    public boolean getBoolean(String name) throws JSONException { Object o = get(name); Boolean r = JSON.toBoolean(o); if (r == null) throw JSON.typeMismatch(name, o, "boolean"); return r; }
    public boolean optBoolean(String name) { return optBoolean(name, false); }
    public boolean optBoolean(String name, boolean fallback) { Boolean r = JSON.toBoolean(opt(name)); return r != null ? r : fallback; }

    public double getDouble(String name) throws JSONException { Object o = get(name); Double r = JSON.toDouble(o); if (r == null) throw JSON.typeMismatch(name, o, "double"); return r; }
    public double optDouble(String name) { return optDouble(name, Double.NaN); }
    public double optDouble(String name, double fallback) { Double r = JSON.toDouble(opt(name)); return r != null ? r : fallback; }

    public int getInt(String name) throws JSONException { Object o = get(name); Integer r = JSON.toInteger(o); if (r == null) throw JSON.typeMismatch(name, o, "int"); return r; }
    public int optInt(String name) { return optInt(name, 0); }
    public int optInt(String name, int fallback) { Integer r = JSON.toInteger(opt(name)); return r != null ? r : fallback; }

    public long getLong(String name) throws JSONException { Object o = get(name); Long r = JSON.toLong(o); if (r == null) throw JSON.typeMismatch(name, o, "long"); return r; }
    public long optLong(String name) { return optLong(name, 0L); }
    public long optLong(String name, long fallback) { Long r = JSON.toLong(opt(name)); return r != null ? r : fallback; }

    public String getString(String name) throws JSONException { Object o = get(name); String r = JSON.toString(o); if (r == null) throw JSON.typeMismatch(name, o, "String"); return r; }
    public String optString(String name) { return optString(name, ""); }
    public String optString(String name, String fallback) { String r = JSON.toString(opt(name)); return r != null ? r : fallback; }

    public JSONArray getJSONArray(String name) throws JSONException { Object o = get(name); if (o instanceof JSONArray) return (JSONArray) o; throw JSON.typeMismatch(name, o, "JSONArray"); }
    public JSONArray optJSONArray(String name) { Object o = opt(name); return o instanceof JSONArray ? (JSONArray) o : null; }
    public JSONObject getJSONObject(String name) throws JSONException { Object o = get(name); if (o instanceof JSONObject) return (JSONObject) o; throw JSON.typeMismatch(name, o, "JSONObject"); }
    public JSONObject optJSONObject(String name) { Object o = opt(name); return o instanceof JSONObject ? (JSONObject) o : null; }

    public JSONArray toJSONArray(JSONArray names) throws JSONException {
        JSONArray result = new JSONArray();
        if (names == null) return null;
        int length = names.length();
        if (length == 0) return null;
        for (int i = 0; i < length; i++) result.put(opt(JSON.toString(names.opt(i))));
        return result;
    }

    public Iterator<String> keys() { return nameValuePairs.keySet().iterator(); }
    public Set<String> keySet() { return nameValuePairs.keySet(); }
    public JSONArray names() { return nameValuePairs.isEmpty() ? null : new JSONArray(new ArrayList<String>(nameValuePairs.keySet())); }

    @Override public String toString() {
        try { JSONStringer s = new JSONStringer(); writeTo(s); return s.toString(); } catch (JSONException e) { return null; }
    }

    public String toString(int indentSpaces) throws JSONException { JSONStringer s = new JSONStringer(indentSpaces); writeTo(s); return s.toString(); }

    void writeTo(JSONStringer stringer) throws JSONException {
        stringer.object();
        for (Map.Entry<String, Object> e : nameValuePairs.entrySet()) stringer.key(e.getKey()).value(e.getValue());
        stringer.endObject();
    }

    public static String numberToString(Number number) throws JSONException {
        if (number == null) throw new JSONException("Number must be non-null");
        double doubleValue = number.doubleValue();
        JSON.checkDouble(doubleValue);
        if (number.equals(NEGATIVE_ZERO)) return "-0";
        long longValue = number.longValue();
        if (doubleValue == (double) longValue) return Long.toString(longValue);
        return number.toString();
    }

    public static String quote(String data) {
        if (data == null) return "\"\"";
        try { JSONStringer s = new JSONStringer(); s.open(JSONStringer.Scope.NULL, ""); s.value(data); s.close(JSONStringer.Scope.NULL, JSONStringer.Scope.NULL, ""); return s.toString(); }
        catch (JSONException e) { throw new AssertionError(); }
    }

    @SuppressWarnings("rawtypes")
    public static Object wrap(Object o) {
        if (o == null) return NULL;
        if (o instanceof JSONArray || o instanceof JSONObject) return o;
        if (o.equals(NULL)) return o;
        try {
            if (o instanceof Collection) return new JSONArray((Collection) o);
            else if (o.getClass().isArray()) return new JSONArray(o);
            if (o instanceof Map) return new JSONObject((Map) o);
            if (o instanceof Boolean || o instanceof Byte || o instanceof Character || o instanceof Double || o instanceof Float
                || o instanceof Integer || o instanceof Long || o instanceof Short || o instanceof String) return o;
            if (o.getClass().getPackage().getName().startsWith("java.")) return o.toString();
        } catch (Exception ignored) { /* wrap returns null when the value is not a JSON type. https://developer.android.com/reference/org/json/JSONObject#wrap(java.lang.Object) */ }
        return null;
    }
}
