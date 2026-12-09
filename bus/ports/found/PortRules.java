// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/data/PortRules.java lines 53-80 (check)
    /**
     * null when the write is allowed, otherwise why not.
     * op: "pub" (tlm, prm), "send" (cmd), "log" (evr), "take" (cmd, clears it; json may be null)
     */
    public static String check(String op, String port, String app, String json) {
        String[] p = PORTS.get(port);
        if (p == null) return "undeclared port " + port + " (add it to docs/ports.json)";
        if (app == null) return "not a family app";
        String type = p[0], owner = p[1];
        if ("pub".equals(op)) {
            if (!"tlm".equals(type) && !"prm".equals(type)) return port + " is a " + type + " port: use " + ("cmd".equals(type) ? "send" : "log");
            if (!owner.equals(app)) return app + " does not own " + port + " (owner: " + owner + ")";
        } else if ("send".equals(op)) {
            if (!"cmd".equals(type)) return port + " is not a cmd port";
        } else if ("log".equals(op)) {
            if (!"evr".equals(type)) return port + " is not an evr port";
        } else if ("take".equals(op)) {
            if (!"cmd".equals(type)) return port + " is not a cmd port";
            if (!owner.equals(app)) return "only " + owner + " clears " + port;
            return null;
        } else return "unknown op " + op;
        if (json == null) return "no value";
        int max = maxBytes(port);
        if (json.length() > max) return "value over " + max + " bytes";
        Object v;
        try { v = parse(json); } catch (IllegalArgumentException e) { return "not JSON: " + e.getMessage(); }
        return validate(SCHEMA.get(port), v, "$");
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/data/PortRules.java lines 46-51 (checkKey)
    /** null when key fits the port: a keyed port needs a key (letters, digits, _ . : -, at most 64), any other port none */
    public static String checkKey(String port, String key) {
        boolean has = key != null && key.length() > 0;
        if (keyed(port)) return has && key.length() <= 64 && key.matches("[A-Za-z0-9_.:-]+") ? null : port + " needs a key (a-z, 0-9, _ . : -, at most 64)";
        return has ? port + " has one value, no key" : null;
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/data/PortRules.java lines 96-126 (validate)
    static String validate(Object schema, Object v, String at) {
        if (!(schema instanceof Map)) return null;
        Map<String, Object> s = (Map<String, Object>) schema;
        Object type = s.get("type");
        if (type instanceof String && !isType((String) type, v)) return at + " should be " + type;
        Object en = s.get("enum");
        if (en instanceof List && !((List<Object>) en).contains(v)) return at + " is not one of " + en;
        if (v instanceof Number) {
            double d = ((Number) v).doubleValue();
            if (s.get("minimum") instanceof Number && d < ((Number) s.get("minimum")).doubleValue()) return at + " is below " + s.get("minimum");
            if (s.get("maximum") instanceof Number && d > ((Number) s.get("maximum")).doubleValue()) return at + " is above " + s.get("maximum");
        }
        if (v instanceof String && s.get("maxLength") instanceof Number && ((String) v).length() > ((Number) s.get("maxLength")).intValue()) return at + " is longer than " + s.get("maxLength");
        if (v instanceof Map) {
            Map<String, Object> o = (Map<String, Object>) v;
            if (s.get("required") instanceof List) for (Object r : (List<Object>) s.get("required")) if (!o.containsKey(r)) return at + "." + r + " is missing";
            if (s.get("properties") instanceof Map) {
                Map<String, Object> props = (Map<String, Object>) s.get("properties");
                for (Map.Entry<String, Object> e : o.entrySet()) {
                    if (!props.containsKey(e.getKey())) continue;
                    String err = validate(props.get(e.getKey()), e.getValue(), at + "." + e.getKey());
                    if (err != null) return err;
                }
            }
        }
        if (v instanceof List && s.get("items") != null) {
            List<Object> l = (List<Object>) v;
            for (int i = 0; i < l.size(); i++) { String err = validate(s.get("items"), l.get(i), at + "[" + i + "]"); if (err != null) return err; }
        }
        return null;
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/data/PortRules.java lines 82-85 (envelope)
    /** The stored form: what was written, by whom, in which order. seq only grows per port. */
    public static String envelope(long seq, long at, String from, String json) {
        return "{\"seq\":" + seq + ",\"at\":" + at + ",\"from\":\"" + from + "\",\"data\":" + json + "}";
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/data/PortRules.java lines 86-92 (seqOf)
    /** seq of a stored envelope, 0 when there is none. */
    public static long seqOf(String env) {
        if (env == null) return 0;
        try { Object o = parse(env); if (o instanceof Map) { Object s = ((Map<?, ?>) o).get("seq"); if (s instanceof Number) return ((Number) s).longValue(); } }
        catch (IllegalArgumentException e) { }
        return 0;
    }
