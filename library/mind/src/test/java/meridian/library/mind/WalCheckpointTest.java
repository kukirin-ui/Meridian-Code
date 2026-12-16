package meridian.library.mind;

import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.util.List;
import java.util.Map;
import org.junit.Test;

public final class WalCheckpointTest {
    private static List<Map<String, Object>> result(long busy, long log, long checkpointed) {
        return List.of(Map.of("busy", busy, "log", log, "checkpointed", checkpointed));
    }

    @Test public void acceptsACompleteCheckpoint() {
        WalCheckpoint.verify(result(0, 12, 12), "legacy");
        WalCheckpoint.verify(result(0, -1, -1), "legacy"); // no WAL was active
    }

    @Test public void rejectsBusyOrPartialCheckpoints() {
        for (List<Map<String, Object>> rows : List.of(result(1, 12, 8), result(0, 12, 11))) {
            try { WalCheckpoint.verify(rows, "legacy"); fail("incomplete checkpoint accepted"); }
            catch (IllegalStateException expected) { assertTrue(expected.getMessage().contains("incomplete")); }
        }
    }

    @Test public void rejectsMissingOrMalformedCheckpointResults() {
        try { WalCheckpoint.verify(List.of(), "legacy"); fail("missing result accepted"); }
        catch (IllegalStateException expected) { assertTrue(expected.getMessage().contains("no result")); }
        try { WalCheckpoint.verify(result(0, 10, 9).subList(0, 1).stream().map(x -> Map.<String, Object>of("busy", "bad", "log", 10, "checkpointed", 10)).toList(), "legacy"); fail("malformed result accepted"); }
        catch (IllegalStateException expected) { assertTrue(expected.getMessage().contains("incomplete")); }
    }
}
