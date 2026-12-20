// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation.net;

import androidx.annotation.NonNull;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * Length-prefixed JSON frames exchanged between the app (client) and the shell-uid
 * helper (server) over a TCP socket bound to 127.0.0.1 only.
 * Frame = 4-byte big-endian length + UTF-8 JSON. First client frame must carry the
 * shared {@code token} the app passed to the helper on its command line.
 */
public final class Protocol {
    /** Legacy name of the old abstract socket. The helper now listens on a loopback TCP port. */
    public static final String SOCKET_BASE = "meridian.core.elevation";
    public static final int MAX_FRAME = 8 * 1024 * 1024;
    public static final int PROTOCOL_VERSION = 1;

    private Protocol() {}

    public static void writeFrame(@NonNull DataOutputStream out, @NonNull JSONObject obj) throws IOException {
        byte[] data = obj.toString().getBytes(StandardCharsets.UTF_8);
        if (data.length > MAX_FRAME) throw new IOException("frame too large");
        out.writeInt(data.length);
        out.write(data);
        out.flush();
    }

    @NonNull
    public static JSONObject readFrame(@NonNull DataInputStream in) throws IOException {
        int len;
        try {
            len = in.readInt();
        } catch (EOFException e) {
            throw new IOException("peer closed", e);
        }
        if (len < 0 || len > MAX_FRAME) throw new IOException("bad frame length " + len);
        byte[] data = new byte[len];
        in.readFully(data);
        try {
            return new JSONObject(new String(data, StandardCharsets.UTF_8));
        } catch (JSONException e) {
            throw new IOException("malformed frame", e);
        }
    }
}
