package meridian.peer.mesh;

import org.junit.Test;
import static org.junit.Assert.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class PeerMeshProtocolTest {
    private static final String A = "00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:01";
    private static final String B = "ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff:ff";
    @Test public void fingerprintsAreStrict() { assertTrue(PeerMeshProtocol.validFingerprint(A)); assertFalse(PeerMeshProtocol.validFingerprint("00:01")); assertFalse(PeerMeshProtocol.validFingerprint(A.replace(":", ""))); }
    @Test public void ackWindowRejectsReplayAndFuture() { assertTrue(PeerMeshProtocol.validAckSequence(3,3,2)); assertFalse(PeerMeshProtocol.validAckSequence(2,3,2)); assertFalse(PeerMeshProtocol.validAckSequence(4,3,2)); }
    @Test public void electionIsStableAndFailoverIsLocal() { assertEquals(A.toUpperCase(),PeerMeshProtocol.electLeader(A,B,true)); assertEquals(A.toUpperCase(),PeerMeshProtocol.electLeader(B,A,true)); assertEquals(B.toUpperCase(),PeerMeshProtocol.electLeader(B,A,false)); }
    @Test public void rpcEnvelopeValidationIsStrict() throws Exception {
        JSONObject request = new JSONObject().put("v",1).put("type","request").put("id","12345678-1234-1234-1234-123456789012").put("method","model.relay").put("payload",new JSONObject());
        assertTrue(PeerMeshProtocol.validRpcRequest(request));
        assertFalse(PeerMeshProtocol.validRpcRequest(new JSONObject().put("v",1).put("type","request").put("id","bad").put("method","model.relay").put("payload",new JSONObject())));
        assertFalse(PeerMeshProtocol.validRpcRequest(request.put("method","../unsafe")));
        JSONObject response = new JSONObject().put("v",1).put("type","response").put("id","12345678-1234-1234-1234-123456789012").put("result",new JSONObject()).put("error","");
        assertTrue(PeerMeshProtocol.validRpcResponse(response));
        assertFalse(PeerMeshProtocol.validRpcResponse(response.put("result", "not-object")));
    }
    @Test public void framingRoundTrips() throws Exception { String s="{\"v\":1,\"type\":\"heartbeat\"}"; ByteArrayOutputStream b=new ByteArrayOutputStream(); PeerMeshProtocol.writeFrame(new DataOutputStream(b),s); assertEquals(s,new String(PeerMeshProtocol.readFrame(new DataInputStream(new ByteArrayInputStream(b.toByteArray()))),StandardCharsets.UTF_8)); }
    @Test public void framingRejectsOversizeAndZero() throws Exception { ByteArrayOutputStream b=new ByteArrayOutputStream(); DataOutputStream out=new DataOutputStream(b); out.writeInt(0); assertThrows(IOException.class,()->PeerMeshProtocol.readFrame(new DataInputStream(new ByteArrayInputStream(b.toByteArray())))); b.reset();out.writeInt(PeerMeshProtocol.MAX_FRAME_BYTES+1); assertThrows(IOException.class,()->PeerMeshProtocol.readFrame(new DataInputStream(new ByteArrayInputStream(b.toByteArray())))); }
    @Test public void identityAndBusySlot() {
        String a = "AB:" + "00:".repeat(30) + "CD", b = "ab:" + "00:".repeat(30) + "cd";
        assertTrue("case does not matter", PeerMeshProtocol.sameFingerprint(a, b));
        assertFalse("another phone's id in the hello", PeerMeshProtocol.sameFingerprint(a, "EF:" + "00:".repeat(30) + "CD"));
        assertTrue("llama-server's busy slot", PeerMeshProtocol.slotBusy("[{\"id\":0,\"is_processing\":true}]"));
        assertTrue("with spaces", PeerMeshProtocol.slotBusy("[{\"is_processing\" : true}]"));
        assertFalse("a free slot", PeerMeshProtocol.slotBusy("[{\"id\":0,\"is_processing\":false}]"));
    }
}
