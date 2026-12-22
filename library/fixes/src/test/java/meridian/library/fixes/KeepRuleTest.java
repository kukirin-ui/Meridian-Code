package meridian.library.fixes;

import static org.junit.Assert.*;

import java.util.Map;
import meridian.kernel.json.Json;
import org.junit.Test;

public class KeepRuleTest {
    @SuppressWarnings("unchecked") static String why(String s) { return KeepRule.why((Map<String, Object>) Json.parse(s)); }
    @Test public void nothingUnprovenBecomesProven() {
        assertNull(why("{\"fix\":{\"test\":{\"cmd\":\"python3 main.py\"}},\"evidence\":\"the Sandbox passed it\"}"));
        assertNotNull(why("{\"fix\":{\"test\":{\"cmd\":\"python3 main.py\"}}}")); assertNotNull(why("{\"fix\":{\"tier\":\"proven\"},\"evidence\":\"I think so\"}"));
        assertNull(why("{\"fix\":{\"tier\":\"verified\"},\"evidence\":\"the check passes\"}")); assertNotNull(why("{\"fix\":{\"tier\":\"verified\"}}"));
        assertNotNull(why("{\"episode\":{\"reward\":1}}")); assertNull(why("{\"episode\":{\"reward\":1,\"evidence\":\"sandbox: passed\"}}")); assertNull(why("{\"episode\":{\"reward\":0}}"));
        assertNotNull(why("{\"card\":{\"confirm\":true}}")); assertNull(why("{\"card\":{}}")); assertNull(why("{\"lesson\":{}}")); assertNull(why("{\"note\":{}}"));
        assertNotNull(why("{}")); assertNotNull(why("{\"note\":{},\"fix\":{}}"));
    }
}
