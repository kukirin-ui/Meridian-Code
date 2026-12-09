package meridian.checks.health;

import static org.junit.Assert.assertEquals;

import java.nio.file.Path;
import java.util.Set;
import meridian.bus.ports.Ports;
import meridian.engine.router.Table;
import org.junit.Test;

/** The repair's two ports are the embedding server and the search index in the one table, not a second list. */
public class SearchPortsTest {
    @Test public void searchPortsMatchTheTable() throws Exception {
        Table t = Table.fromDir(Path.of("../../ports"), Path.of("../../engine/router/conf/jobs.json"),
            Set.of("core", "chat", "gaming", "parallel", "nullcloud"));
        assertEquals(t.byRole("embedding"), SelfCheck.SEARCH_PORTS[0]);
        assertEquals(t.byRole("search"), SelfCheck.SEARCH_PORTS[1]);
        assertEquals(Ports.model("embedding"), SelfCheck.SEARCH_PORTS[0]);
        assertEquals(Ports.model("search"), SelfCheck.SEARCH_PORTS[1]);
    }
}
