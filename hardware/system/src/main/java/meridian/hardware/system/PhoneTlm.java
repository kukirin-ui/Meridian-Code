package meridian.hardware.system;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 2.6.58: Core's reading of the phone for the tlm.phone port (docs/ports.json). Plain Java: the JVM tests run it. */
public final class PhoneTlm {
    private PhoneTlm() { }
    private static final Pattern T = Pattern.compile("mValue=(-?[\\d.]+), mType=(-?\\d+), mName=([^,}]+)");
    private static final Pattern M = Pattern.compile("^(MemTotal|MemAvailable):\\s+(\\d+)", Pattern.MULTILINE);

    /** the tlm.phone value from the helper's output, or null when nothing was read. The last reading of a sensor wins. */
    public static String json(String out, long at) {
        Map<String, double[]> z = new LinkedHashMap<String, double[]>();
        Matcher m = T.matcher(out);
        while (m.find()) {
            double v; int type;
            try { v = Double.parseDouble(m.group(1)); type = Integer.parseInt(m.group(2)); } catch (NumberFormatException e) { continue; }
            if (v <= -30 || v >= 150) continue;
            z.put(m.group(3).trim(), new double[] { Math.round(v * 10) / 10.0, type });
        }
        if (z.isEmpty()) return null;
        double cpu = -999, gpu = -999, bat = -999;
        StringBuilder sb = new StringBuilder("{\"at\":").append(at).append(",\"zones\":[");
        boolean first = true;
        for (Map.Entry<String, double[]> e : z.entrySet()) {
            double t = e.getValue()[0]; int type = (int) e.getValue()[1];
            if (type == 0) cpu = Math.max(cpu, t); else if (type == 1) gpu = Math.max(gpu, t);
            else if (type == 2 && !e.getKey().toLowerCase().contains("sub")) bat = Math.max(bat, t);
            if (!first) sb.append(','); first = false;
            sb.append("{\"n\":\"").append(e.getKey().replaceAll("[^A-Za-z0-9_ .-]", "").substring(0, Math.min(64, e.getKey().replaceAll("[^A-Za-z0-9_ .-]", "").length())))
              .append("\",\"t\":").append(t).append(",\"type\":").append(type).append('}');
        }
        sb.append(']');
        if (cpu > -999) sb.append(",\"cpu\":").append(cpu);
        if (gpu > -999) sb.append(",\"gpu\":").append(gpu);
        if (bat > -999) sb.append(",\"battery\":").append(bat);
        Matcher mm = M.matcher(out);
        while (mm.find()) sb.append(",\"").append("MemTotal".equals(mm.group(1)) ? "memTotal" : "memAvail").append("\":").append(mm.group(2));
        /* /proc/net/dev: "iface: rxBytes rxPackets errs drop fifo frame compressed multicast txBytes txPackets ..." */
        int at0 = out.indexOf("NETDEV");
        if (at0 >= 0) {
            long rb = 0, rp = 0, tb = 0, tp = 0; boolean any = false;
            for (String l : out.substring(at0).split("\n")) {
                int c = l.indexOf(':'); if (c < 0) continue;
                String name = l.substring(0, c).trim(); if (name.equals("lo") || name.contains(" ") || name.length() == 0) continue;
                String[] f = l.substring(c + 1).trim().split("\\s+"); if (f.length < 10) continue;
                try { rb += Long.parseLong(f[0]); rp += Long.parseLong(f[1]); tb += Long.parseLong(f[8]); tp += Long.parseLong(f[9]); any = true; } catch (NumberFormatException e) { }
            }
            if (any) sb.append(",\"net\":{\"rxBytes\":").append(rb).append(",\"txBytes\":").append(tb).append(",\"rxPackets\":").append(rp).append(",\"txPackets\":").append(tp).append('}');
        }
        return sb.append('}').toString();
    }
}
