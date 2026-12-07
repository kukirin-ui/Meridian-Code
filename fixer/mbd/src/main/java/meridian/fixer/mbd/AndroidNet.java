package meridian.fixer.mbd;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.kernel.json.Json;

/**
 * The network as Android measured it, as probe observations (source "android:net"): any transport up -> android.net, a
 * connect to a literal IP -> net.reach, a name lookup -> net.dns. Private DNS and the DNS servers ride along as evidence;
 * a missing or non-boolean part gives no observation. From meridian-mbd.js (observationsFromAndroidNet).
 */
public final class AndroidNet {
    private AndroidNet() { }

    @SuppressWarnings("unchecked")
    public static List<Object> observations(Object j) {
        if (j instanceof String) { try { j = Json.parse((String) j); } catch (IllegalArgumentException e) { return new ArrayList<>(); } }
        List<Object> out = new ArrayList<>();
        if (!(j instanceof Map)) return out;
        Map<String, Object> m = (Map<String, Object>) j;
        Object privateDns = m.get("privateDns");
        Object dns = m.get("dnsServers") instanceof List ? new ArrayList<>((List<Object>) m.get("dnsServers")) : null;
        Object t = m.get("transport");
        if (t instanceof Map) {
            Map<String, Object> tm = (Map<String, Object>) t;
            if (tm.get("wifi") instanceof Boolean || tm.get("cell") instanceof Boolean || tm.get("vpn") instanceof Boolean) {
                Map<String, Object> tr = new LinkedHashMap<>(); tr.put("wifi", truthy(tm.get("wifi"))); tr.put("cell", truthy(tm.get("cell"))); tr.put("vpn", truthy(tm.get("vpn")));
                Map<String, Object> d = new LinkedHashMap<>(); d.put("transport", tr);
                add(out, m, privateDns, dns, "android.net", truthy(tm.get("wifi")) || truthy(tm.get("cell")) || truthy(tm.get("vpn")), "android:transport", d, null);
            }
        }
        Object c = m.get("connect");
        if (c instanceof Map && ((Map<String, Object>) c).get("ok") instanceof Boolean) {
            Map<String, Object> cm = (Map<String, Object>) c, d = new LinkedHashMap<>();
            d.put("ip", cm.get("ip")); d.put("port", cm.get("port")); d.put("ms", cm.get("ms"));
            add(out, m, privateDns, dns, "net.reach", (Boolean) cm.get("ok"), "android:connect", d, cm.get("error"));
        }
        Object r = m.get("resolve");
        if (r instanceof Map && ((Map<String, Object>) r).get("ok") instanceof Boolean) {
            Map<String, Object> rm = (Map<String, Object>) r, d = new LinkedHashMap<>();
            d.put("host", rm.get("host")); d.put("ms", rm.get("ms"));
            add(out, m, privateDns, dns, "net.dns", (Boolean) rm.get("ok"), "android:resolve", d, rm.get("error"));
        }
        return out;
    }

    static void add(List<Object> out, Map<String, Object> j, Object privateDns, Object dns, String component, boolean ok, String code, Map<String, Object> detail, Object err) {
        Map<String, Object> ev = new LinkedHashMap<>(); ev.put("privateDns", privateDns); ev.put("dnsServers", dns); ev.putAll(detail);
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("source", "android:net"); o.put("component", component); o.put("kind", "probe"); o.put("ok", ok); o.put("severity", ok ? "info" : "error");
        o.put("file", null); o.put("line", null); o.put("col", null); o.put("code", code);
        o.put("message", truthy(err) ? meridian.kernel.jscompat.Js.string(err) : ""); o.put("evidence", ev); o.put("ts", truthy(j.get("ts")) ? j.get("ts") : null);
        out.add(o);
    }
    static boolean truthy(Object v) { return v != null && !Boolean.FALSE.equals(v) && !"".equals(v) && !(v instanceof Double && ((Double) v == 0 || ((Double) v).isNaN())); }
}
