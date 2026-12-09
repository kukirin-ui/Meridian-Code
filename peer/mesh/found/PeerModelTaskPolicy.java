// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/peer/PeerModelTaskPolicy.java, whole file (lines 1-23)
// SPDX-License-Identifier: Apache-2.0
package com.meridian.core.peer;

import org.json.JSONObject;
import java.net.InetAddress;
import java.net.URL;

/** Conservative eligibility rules for automatic local-to-paired-model failover. */
public final class PeerModelTaskPolicy {
    private PeerModelTaskPolicy() {}
    public static final int MAX_BODY_BYTES = 48 * 1024;
    public static boolean eligible(String url, String body, String headers) {
        if (url == null || body == null || body.isEmpty() || headers == null || !headers.trim().isEmpty()) return false;
        try {
            if (body.getBytes("UTF-8").length > MAX_BODY_BYTES) return false;
            URL u = new URL(url);
            if (!"http".equalsIgnoreCase(u.getProtocol()) || u.getUserInfo() != null || u.getQuery() != null || u.getRef() != null || !InetAddress.getByName(u.getHost()).isLoopbackAddress()) return false;
            JSONObject request = new JSONObject(body);
            return u.getPath().replaceAll("/+$", "").endsWith("/v1/chat/completions") && request.has("messages") && !request.optBoolean("stream", false);
        } catch (Throwable ignored) { return false; }
    }
}
