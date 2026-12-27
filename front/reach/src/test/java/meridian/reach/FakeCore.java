package meridian.reach;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Core that can be stopped in the middle of a test. The same rules as the fake-core provider. */
public final class FakeCore implements CoreBus {
    public boolean installed = true;
    public boolean up = true;
    public final Map<String, String> ports = new HashMap<String, String>();
    public final List<String> got = new ArrayList<String>();
    public final Set<String> once = new HashSet<String>();

    @Override public boolean installed() { return installed; }
    @Override public boolean up() { return installed && up; }
    @Override public String read(String port) { return up() ? ports.get(port) : null; }
    @Override public String publish(String port, String json) {
        if (!up()) return "Core is not answering.";
        String why = PortGate.pub("reach", port, json);
        if (why != null) return why;
        ports.put(port, json);
        return null;
    }
    @Override public String deliver(String op, String payload) {
        if (!up()) return "Core is not answering.";
        int nl = payload.indexOf('\n');
        String id = payload.startsWith("id:") && nl > 0 ? payload.substring(3, nl) : payload;
        if (!once.add(id)) return null;
        got.add(op + " " + id);
        return null;
    }
}
