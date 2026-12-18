package meridian.cloud.complete;

import static org.junit.Assert.assertTrue;
import org.junit.Test;

public final class OnlinePolicyTest {
    @Test public void onlineModelsRemainDisabledByTheSingleProductPolicy() {
        assertTrue(OnlinePolicy.ONLINE_OFF);
        assertTrue(!OnlinePolicy.enabled());
        assertTrue(OnlinePolicy.OFF_WHY.contains("local models only"));
    }
}
