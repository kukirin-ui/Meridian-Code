package meridian.engine.porthealth;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.engine.router.Router;

/**
 * What each port is doing now (the old Chat's localEngineStatus and port windows' state poll): script/health.sh reads
 * every port's own answers, and here they are judged with engine/router's Router.health, the one rule for UP, BUSY,
 * LOADING and DOWN. Also what runs there: the process, its context, its real RAM, its model file.
 */
public final class PortHealth {
    private PortHealth() { }

    public static final class State {
        public final int port, ctx; public final long pid, anonMb, fileMb; public final Router.Health health; public final String model;
        State(int port, long pid, Router.Health h, int ctx, long anon, long file, String model) { this.port = port; this.pid = pid; this.health = h; this.ctx = ctx; this.anonMb = anon; this.fileMb = file; this.model = model; }
        /** a server answers on the port, but no llama-server process of this phone's has it (another program holds it) */
        public boolean foreign() { return pid < 0 && health != Router.Health.DOWN; }
        public String json() {
            return String.format(java.util.Locale.ROOT, "{\"port\":%d,\"health\":\"%s\",\"pid\":%d,\"ctx\":%d,\"anonMb\":%d,\"fileMb\":%d,\"model\":%s}",
                port, health, pid, ctx, anonMb, fileMb, meridian.kernel.json.Json.json(model));
        }
    }

    static final Pattern LINE = Pattern.compile("^PORT (\\d+) pid=(\\d+|-) h=(\\d+) hb=(\\S*) s=(\\d+) sb=([01]) ctx=(\\d+) anon=(\\d+) file=(\\d+) model=(\\S+)$");

    /** health.sh's output, one state per port line */
    public static List<State> read(String out) {
        List<State> r = new ArrayList<>();
        for (String l : (out == null ? "" : out).split("\n")) {
            Matcher m = LINE.matcher(l.trim()); if (!m.matches()) continue;
            int h = Integer.parseInt(m.group(3)), s = Integer.parseInt(m.group(5));
            String slots = "1".equals(m.group(6)) ? "[{\"is_processing\":true}]" : s == 200 ? "[{\"is_processing\":false}]" : "";
            Router.Health health = Router.health(h, m.group(4), s, slots);
            r.add(new State(Integer.parseInt(m.group(1)), "-".equals(m.group(2)) ? -1 : Long.parseLong(m.group(2)), health, Integer.parseInt(m.group(7)),
                Long.parseLong(m.group(8)), Long.parseLong(m.group(9)), "-".equals(m.group(10)) ? "" : m.group(10)));
        }
        return r;
    }

    /** the Termux command for these ports */
    public static String command(int... ports) {
        StringBuilder b = new StringBuilder("sh \"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}/port-health/script/health.sh\"");
        for (int p : ports) b.append(' ').append(p);
        return b.toString();
    }
}
