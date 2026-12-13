package meridian.checks.health;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** M6 the widget's words: Core's own readings, unknown stays unknown */
public class GlanceTest {
    @Test public void temperatureFromTheBattery() {
        assertEquals("Phone 31.4 °C", Glance.temperature(314));
        assertEquals("unknown is said, never a made-up number", "Phone: temperature unknown", Glance.temperature(-1000));
        assertEquals("Phone: temperature unknown", Glance.temperature(5000));
    }

    @Test public void theModelPortAsItAnswered() {
        assertEquals("Model on 8080: ready", Glance.model(new SelfCheck.Port(8080, "Main model", true, true, null)));
        assertEquals("Model on 8080: loading", Glance.model(new SelfCheck.Port(8080, "Main model", true, false, true, null)));
        assertEquals("Model on 8080: down", Glance.model(new SelfCheck.Port(8080, "Main model", true, false, "refused")));
        assertEquals("Model on 8080: not answering", Glance.model(new SelfCheck.Port(8080, "Main model", false, false, "refused")));
        assertEquals("Model: not read", Glance.model(null));
    }
}
