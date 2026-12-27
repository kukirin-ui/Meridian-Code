package meridian.reach;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Core that can be stopped in the middle of a test. Posts are kept so a test sees method, namespace and value. */
public final class FakeCore implements CoreBus {
    public static final class Post {
        public final String method, ns, value;
        public Post(String method, String ns, String value) { this.method = method; this.ns = ns; this.value = value; }
    }

    public boolean installed = true;
    public boolean up = true;
    public long blockMs = 0;
    public long upDelayMs = 0;
    public final Map<String, String> ports = new HashMap<String, String>();
    public final List<Post> posts = new ArrayList<Post>();
    public final Set<String> once = new HashSet<String>();

    @Override public boolean installed() { return installed; }
    @Override public boolean up() { delayUp(); block(); return installed && up; }
    @Override public String read(String port) { block(); return installed && up ? ports.get(port) : null; }
    @Override public String publish(String port, String json) {
        if (!up()) return "Core is not answering.";
        String why = PortGate.pub("reach", port, json);
        if (why != null) return why;
        ports.put(port, json);
        return null;
    }
    @Override public String post(long id, String method, String namespace, String value) {
        if (!up()) return "Core is not answering.";
        String port = namespace != null && namespace.startsWith("port.") ? namespace.substring(5) : namespace;
        String why;
        if ("pub".equals(method)) why = PortGate.pub("reach", port, value);
        else if ("log".equals(method)) why = PortGate.log("reach", port, value);
        else why = "Fake-core does not do " + method + ".";
        if (why != null) return why;
        if (!once.add(String.valueOf(id))) return null;
        posts.add(new Post(method, namespace, value));
        if ("pub".equals(method)) ports.put(port, value);
        return null;
    }

    private boolean delayedUp;

    private void delayUp() {
        if (upDelayMs <= 0 || delayedUp) return;
        delayedUp = true;
        try { Thread.sleep(upDelayMs); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    private void block() {
        if (blockMs <= 0) return;
        try { Thread.sleep(blockMs); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }
}
