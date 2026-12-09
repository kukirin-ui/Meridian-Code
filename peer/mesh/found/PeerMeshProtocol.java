// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/peer/PeerMeshProtocol.java, whole file (lines 1-65)
// SPDX-License-Identifier: Apache-2.0
package com.meridian.core.peer;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Pure protocol helpers shared by the Android transport and JVM tests. */
public final class PeerMeshProtocol {
    public static final int MAX_FRAME_BYTES = 128 * 1024;
    private PeerMeshProtocol() {}

    public static byte[] encodeFrame(String json) throws IOException {
        if (json == null) throw new IOException("null frame");
        byte[] payload = json.getBytes(StandardCharsets.UTF_8);
        if (payload.length == 0 || payload.length > MAX_FRAME_BYTES) throw new IOException("frame length out of range");
        return payload;
    }
    public static void writeFrame(DataOutputStream out, String json) throws IOException {
        byte[] payload = encodeFrame(json);
        out.writeInt(payload.length);
        out.write(payload);
        out.flush();
    }
    public static byte[] readFrame(DataInputStream in) throws IOException {
        final int size;
        try { size = in.readInt(); } catch (EOFException eof) { return null; }
        if (size <= 0 || size > MAX_FRAME_BYTES) throw new IOException("frame length out of range");
        byte[] payload = new byte[size];
        in.readFully(payload);
        return payload;
    }
    public static boolean validFingerprint(String fingerprint) {
        return fingerprint != null && fingerprint.matches("(?i)([0-9a-f]{2}:){31}[0-9a-f]{2}");
    }
    public static boolean sameFingerprint(String a, String b) { return validFingerprint(a) && validFingerprint(b) && a.equalsIgnoreCase(b); }
    /** llama-server's /slots answer says a slot is busy ("is_processing": true), with or without spaces */
    public static boolean slotBusy(String slotsJson) { return slotsJson != null && java.util.regex.Pattern.compile("\"is_processing\"\\s*:\\s*true").matcher(slotsJson).find(); }
    public static boolean validHeartbeatSequence(long sequence) { return sequence > 0; }
    public static boolean validRpcId(String id) { return id != null && id.matches("[0-9a-fA-F-]{36}"); }
    public static boolean validRpcMethod(String method) { return method != null && method.matches("[a-zA-Z0-9_.-]{1,64}"); }
    public static boolean validRpcRequest(JSONObject message) {
        if (message == null || message.optInt("v") != 1 || !"request".equals(message.optString("type"))) return false;
        if (!validRpcId(message.optString("id")) || !validRpcMethod(message.optString("method"))) return false;
        JSONObject payload = message.optJSONObject("payload");
        if (payload == null) return false;
        try { return encodeFrame(message.toString()).length <= MAX_FRAME_BYTES; } catch (IOException e) { return false; }
    }
    public static boolean validRpcResponse(JSONObject message) {
        if (message == null || message.optInt("v") != 1 || !"response".equals(message.optString("type")) || !validRpcId(message.optString("id"))) return false;
        if (!(message.opt("error") instanceof String) || message.optJSONObject("result") == null) return false;
        try { return encodeFrame(message.toString()).length <= MAX_FRAME_BYTES; } catch (IOException e) { return false; }
    }
    public static boolean validAckSequence(long ack, long sent, long lastAck) { return ack > lastAck && ack <= sent; }
    /** Deterministic two-node election: smallest normalized SHA-256 pin is leader. */
    public static String electLeader(String local, String peer, boolean peerLeaseValid) {
        if (!validFingerprint(local)) throw new IllegalArgumentException("invalid local fingerprint");
        if (!peerLeaseValid || !validFingerprint(peer)) return local.toUpperCase();
        return local.compareToIgnoreCase(peer) <= 0 ? local.toUpperCase() : peer.toUpperCase();
    }
}
