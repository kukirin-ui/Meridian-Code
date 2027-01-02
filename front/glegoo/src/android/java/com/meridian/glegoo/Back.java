package com.meridian.glegoo;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Map;

import meridian.glegoo.SignIn;

/** Where the browser comes back to after the sign-in: this phone only (127.0.0.1), a port Android picks, for ten minutes, one answer. */
final class Back implements AutoCloseable {
    private final ServerSocket s;
    Back() throws IOException { s = new ServerSocket(0, 4, InetAddress.getByName("127.0.0.1")); s.setSoTimeout(1000); }
    int port() { return s.getLocalPort(); }

    /** {code} or {why}; null when nobody came in time or it was closed */
    Map<String, String> wait(String state) {
        long end = System.currentTimeMillis() + 600_000;
        while (System.currentTimeMillis() < end && !s.isClosed()) {
            try (Socket c = s.accept()) {
                c.setSoTimeout(5000);
                Map<String, String> a = SignIn.answer(new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.US_ASCII), 9000).readLine(), state);
                String say = a == null ? "" : a.containsKey("code") ? "You are signed in. Go back to GleGoo." : a.get("why") + " Go back to GleGoo.";
                String html = "<!doctype html><meta name=viewport content='width=device-width'><title>GleGoo</title><body style='background:#0b0f16;color:#dfe7f2;font:18px system-ui;padding:3rem 1.5rem'><p>" + say
                    + "</p><p><a style='color:#9fc0e8' href='intent://back#Intent;scheme=glegoo;package=com.meridian.glegoo;end'>Open GleGoo</a></p>";
                byte[] b = html.getBytes(StandardCharsets.UTF_8);
                c.getOutputStream().write(((a == null ? "HTTP/1.1 404 Not Found" : "HTTP/1.1 200 OK") + "\r\nContent-Type: text/html; charset=utf-8\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: " + (a == null ? 0 : b.length) + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                if (a != null) { c.getOutputStream().write(b); return a; }
            } catch (SocketTimeoutException again) { continue; }   // nobody yet: look whether it was closed, and wait on
            catch (IOException e) { if (!s.isClosed()) android.util.Log.w("glegoo", "a visitor was not understood", e); }
        }
        return null;
    }
    @Override public void close() { try { s.close(); } catch (IOException e) { android.util.Log.w("glegoo", "the port did not close", e); } }
}
