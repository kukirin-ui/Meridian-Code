package com.meridian.nullcloud;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.junit.Test;

public class PinnedProxyTest {
    @Test public void httpProxyPinsTargetAndPreservesHost() throws Exception {
        try (ServerSocket target = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            final String[] request = { "" };
            Thread server = new Thread(() -> {
                try (Socket s = target.accept()) {
                    BufferedReader r = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.ISO_8859_1));
                    String line = r.readLine();
                    StringBuilder b = new StringBuilder(line);
                    while ((line = r.readLine()) != null && !line.isEmpty()) b.append("\n").append(line);
                    request[0] = b.toString();
                    OutputStream o = s.getOutputStream();
                    o.write("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nOK".getBytes(StandardCharsets.ISO_8859_1));
                    o.flush();
                } catch (Exception e) { throw new RuntimeException(e); }
            });
            server.start();
            URL url = URI.create("http://example.test:" + target.getLocalPort() + "/hello?q=1").toURL();
            HttpURLConnection c = (HttpURLConnection) url.openConnection(PinnedProxy.start(url,
                new InetAddress[] { InetAddress.getByName("127.0.0.1") }, 1000, 2000));
            c.setConnectTimeout(2000); c.setReadTimeout(2000);
            assertEquals(200, c.getResponseCode());
            assertEquals("OK", new String(c.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
            c.disconnect(); server.join(2000);
            assertTrue(request[0].startsWith("GET /hello?q=1 HTTP/1.1"));
            assertTrue(request[0].contains("Host: example.test:" + target.getLocalPort()));
        }
    }

    @Test public void connectProxyTunnelsToPinnedTarget() throws Exception {
        try (ServerSocket target = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            Thread server = new Thread(() -> {
                try (Socket s = target.accept()) {
                    byte[] b = s.getInputStream().readNBytes(4);
                    if (b.length == 4) s.getOutputStream().write("pong".getBytes(StandardCharsets.US_ASCII));
                } catch (Exception e) { throw new RuntimeException(e); }
            });
            server.start();
            URL url = URI.create("https://example.test:" + target.getLocalPort() + "/").toURL();
            Proxy proxy = PinnedProxy.start(url, new InetAddress[] { InetAddress.getByName("127.0.0.1") }, 1000, 2000);
            InetSocketAddress proxyAddress = (InetSocketAddress) proxy.address();
            try (Socket client = new Socket(proxyAddress.getAddress(), proxyAddress.getPort())) {
                client.setSoTimeout(2000);
                OutputStream out = client.getOutputStream();
                out.write(("CONNECT example.test:" + target.getLocalPort() + " HTTP/1.1\r\nHost: example.test\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                out.flush();
                BufferedReader in = new BufferedReader(new InputStreamReader(client.getInputStream(), StandardCharsets.US_ASCII));
                assertTrue(in.readLine().contains("200 Connection Established"));
                while (!in.readLine().isEmpty()) { }
                out.write("ping".getBytes(StandardCharsets.US_ASCII)); out.flush();
                assertEquals("pong", new String(client.getInputStream().readNBytes(4), StandardCharsets.US_ASCII));
            }
            server.join(2000);
        }
    }

    @Test public void rejectsPrivateSharedAndDocumentationAddressRanges() throws Exception {
        for (String ip : new String[] { "127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.0.1", "169.254.1.1",
                "100.64.0.1", "192.0.2.1", "198.51.100.1", "203.0.113.1", "224.0.0.1", "::1", "fd00::1",
                "fe80::1", "2001:db8::1", "2002::1", "3fff::1" })
            assertTrue("accepted non-public address " + ip, !PinnedProxy.isPublicAddress(InetAddress.getByName(ip)));
        assertTrue(PinnedProxy.isPublicAddress(InetAddress.getByName("8.8.8.8")));
        assertTrue(PinnedProxy.isPublicAddress(InetAddress.getByName("2606:4700:4700::1111")));
        assertEquals(1, PinnedProxy.resolvePublic("[2606:4700:4700::1111]").length);
    }
}
