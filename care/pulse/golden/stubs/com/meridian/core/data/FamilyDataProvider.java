package com.meridian.core.data;
import java.util.*;
/** stub: the keyed ports in a map */
public final class FamilyDataProvider {
    public static final Map<String, String> PORTS = new LinkedHashMap<>();
    public static String portData(android.content.Context c, String port, String key) { return PORTS.get(port + "/" + key); }
    public static void publish(android.content.Context c, String port, String key, String value) { PORTS.put(port + "/" + key, value); }
    public static List<String> values(android.content.Context c, String port) { return new ArrayList<>(); }
}
