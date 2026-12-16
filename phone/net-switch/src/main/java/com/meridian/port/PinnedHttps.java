package com.meridian.port;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.HttpURLConnection;

/**
 * Opens public HTTPS connections through a one-request loopback CONNECT proxy pinned to validated DNS results.
 * TLS remains end-to-end to the original host, preserving SNI and normal certificate/hostname verification.
 */
public final class PinnedHttps {
    private PinnedHttps() { }

    public static HttpURLConnection open(URL original, int connectMs, int readMs) throws IOException {
        if (!"https".equalsIgnoreCase(original.getProtocol())) throw new IOException("HTTPS required for public hosts");
        Proxy proxy = proxy(original, resolvePublic(original.getHost()), connectMs, readMs);
        HttpURLConnection c = (HttpURLConnection) original.openConnection(proxy);
        c.setConnectTimeout(connectMs);
        c.setReadTimeout(readMs);
        c.setInstanceFollowRedirects(false);
        return c;
    }

    public static boolean publicHost(String host) {
        try { resolvePublic(host); return true; }
        catch (IOException e) { return false; }
    }

    private static Proxy proxy(URL original, InetAddress[] targets, int connectMs, int readMs) throws IOException {
        if (targets.length == 0) throw new IOException("no resolved addresses");
        ServerSocket server = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
        server.setSoTimeout(Math.max(1000, connectMs + 1000));
        int localPort = server.getLocalPort();
        Thread worker = new Thread(() -> serve(server, original, targets, effectivePort(original), connectMs, readMs),
            "meridian-pinned-https-proxy");
        worker.setDaemon(true);
        worker.start();
        return new Proxy(Proxy.Type.HTTP, new InetSocketAddress(InetAddress.getByName("127.0.0.1"), localPort));
    }

    private static InetAddress[] resolvePublic(String host) throws IOException {
        if (host == null || host.isEmpty()) throw new IOException("host");
        String lookup = host.startsWith("[") && host.endsWith("]") ? host.substring(1, host.length() - 1) : host;
        InetAddress[] addresses = InetAddress.getAllByName(lookup);
        if (addresses.length == 0) throw new IOException("host did not resolve");
        for (InetAddress address : addresses)
            if (!isPublicAddress(address)) throw new IOException("non-public address: " + address.getHostAddress());
        return addresses;
    }

    static boolean isPublicAddress(InetAddress address) {
        if (address == null || address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isSiteLocalAddress()
                || address.isLinkLocalAddress() || address.isMulticastAddress()) return false;
        byte[] b = address.getAddress();
        if (b.length == 4) {
            int a = b[0] & 255, y = b[1] & 255, z = b[2] & 255;
            if (a == 0 || a == 10 || a == 127 || a >= 224) return false;
            if (a == 100 && y >= 64 && y <= 127) return false;
            if (a == 172 && y >= 16 && y <= 31) return false;
            if (a == 192 && y == 0) return false;
            if (a == 192 && y == 88 && z == 99) return false;
            if (a == 198 && (y == 18 || y == 19)) return false;
            if (a == 198 && y == 51 && z == 100) return false;
            if (a == 203 && y == 0 && z == 113) return false;
            return true;
        }
        if (b.length == 16) {
            if ((b[0] & 0xE0) != 0x20) return false;
            int a = b[0] & 255, y = b[1] & 255, z = b[2] & 255, w = b[3] & 255;
            if (a == 0x20 && y == 0x01 && z == 0 && w == 0) return false;
            if (a == 0x20 && y == 0x01 && z == 0x0D && w == 0xB8) return false;
            if (a == 0x20 && y == 0x02) return false;
            if (a == 0x20 && y == 0x01 && z == 0 && ((w & 0xF0) == 0x10 || (w & 0xF0) == 0x20)) return false;
            if (a == 0x3F && y == 0xFF) return false;
            return true;
        }
        return false;
    }

    private static void serve(ServerSocket server, URL original, InetAddress[] targets, int port, int connectMs, int readMs) {
        try (ServerSocket listener = server; Socket client = listener.accept()) {
            client.setSoTimeout(readMs);
            InputStream fromClient = client.getInputStream();
            OutputStream toClient = client.getOutputStream();
            String line = readLine(fromClient);
            if (line == null) return;
            String[] request = line.split(" ", 3);
            if (request.length != 3 || !"CONNECT".equalsIgnoreCase(request[0])) {
                status(toClient, 405, "Method Not Allowed");
                return;
            }
            readHeaders(fromClient);
            if (!authority(original).equalsIgnoreCase(request[1])) {
                status(toClient, 400, "Bad Request");
                return;
            }
            Socket upstream;
            try { upstream = connect(targets, port, connectMs, readMs); }
            catch (IOException e) { status(toClient, 502, "Bad Gateway"); return; }
            try (Socket remote = upstream) {
                toClient.write("HTTP/1.1 200 Connection Established\r\nProxy-Agent: Meridian\r\n\r\n".getBytes("ISO-8859-1"));
                toClient.flush();
                tunnel(client, remote);
            }
        } catch (Throwable ignored) {
            // The caller observes a connection failure/timeout; no alternate error-data channel is exposed.
        }
    }

    private static Socket connect(InetAddress[] addresses, int port, int connectMs, int readMs) throws IOException {
        IOException last = null;
        for (InetAddress address : addresses) {
            Socket s = new Socket();
            try {
                s.connect(new InetSocketAddress(address, port), connectMs);
                s.setSoTimeout(readMs);
                return s;
            } catch (IOException e) {
                last = e;
                try { s.close(); } catch (IOException ignored) { }
            }
        }
        throw last == null ? new IOException("no address connected") : last;
    }

    private static void tunnel(Socket client, Socket remote) throws IOException {
        Thread upstream = new Thread(() -> {
            try { copy(client.getInputStream(), remote.getOutputStream()); } catch (IOException ignored) { }
            try { remote.shutdownOutput(); } catch (IOException ignored) { }
        }, "meridian-pinned-proxy-upstream");
        upstream.setDaemon(true);
        upstream.start();
        try { copy(remote.getInputStream(), client.getOutputStream()); }
        finally {
            try { client.close(); } catch (IOException ignored) { }
            try { remote.close(); } catch (IOException ignored) { }
        }
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) != -1) { out.write(buf, 0, n); out.flush(); }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') {
                byte[] raw = b.toByteArray();
                int len = raw.length;
                if (len > 0 && raw[len - 1] == '\r') len--;
                return new String(raw, 0, len, "ISO-8859-1");
            }
            if (b.size() >= 8192) throw new IOException("proxy header line too long");
            b.write(c);
        }
        return b.size() == 0 ? null : b.toString("ISO-8859-1");
    }

    private static void readHeaders(InputStream in) throws IOException {
        int bytes = 0;
        while (true) {
            String line = readLine(in);
            if (line == null) throw new IOException("incomplete proxy headers");
            bytes += line.length() + 2;
            if (bytes > 32768) throw new IOException("proxy headers too large");
            if (line.isEmpty()) return;
        }
    }

    private static int effectivePort(URL u) { return u.getPort() >= 0 ? u.getPort() : u.getDefaultPort(); }

    private static String authority(URL u) {
        String host = u.getHost();
        if (host.indexOf(':') >= 0 && !host.startsWith("[")) host = "[" + host + "]";
        return host + ":" + effectivePort(u);
    }

    private static void status(OutputStream out, int code, String message) throws IOException {
        out.write(("HTTP/1.1 " + code + " " + message + "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n").getBytes("ISO-8859-1"));
        out.flush();
    }
}
