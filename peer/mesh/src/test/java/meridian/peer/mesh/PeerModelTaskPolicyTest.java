package meridian.peer.mesh;
import org.junit.Test;
import static org.junit.Assert.*;
public class PeerModelTaskPolicyTest {
    private static final String BODY = "{\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}]}";
    @Test public void localCompletionIsEligible() { assertTrue(PeerModelTaskPolicy.eligible("http://127.0.0.1:8080/v1/chat/completions", BODY, "")); }
    @Test public void remoteHostsAreRejected() { assertFalse(PeerModelTaskPolicy.eligible("http://example.com/v1/chat/completions", BODY, "")); }
    @Test public void nonCompletionPathRejected() { assertFalse(PeerModelTaskPolicy.eligible("http://127.0.0.1:8080/v1/models", BODY, "")); }
    @Test public void streamingRequestRejected() { assertFalse(PeerModelTaskPolicy.eligible("http://127.0.0.1:8080/v1/chat/completions", "{\"messages\":[],\"stream\":true}", "")); }
    @Test public void authHeadersRejected() { assertFalse(PeerModelTaskPolicy.eligible("http://127.0.0.1:8080/v1/chat/completions", BODY, "{\"Authorization\":\"secret\"}")); }
    @Test public void oversizedPayloadRejected() { assertFalse(PeerModelTaskPolicy.eligible("http://127.0.0.1:8080/v1/chat/completions", "x".repeat(PeerModelTaskPolicy.MAX_BODY_BYTES+1), "")); }
}
