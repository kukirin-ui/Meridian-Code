package meridian.reach;

/** A failed connection, in words the owner can read. The class name is enough; the message may contain a host and nothing else. */
public final class HttpFault {
    private HttpFault() { }

    public static String words(String type, String message) {
        if ("UnknownHostException".equals(type)) return "No such host.";
        if ("SocketTimeoutException".equals(type) || "InterruptedIOException".equals(type)) return "The connection timed out.";
        if ("SSLHandshakeException".equals(type) || "SSLException".equals(type) || "CertificateException".equals(type)) return "The certificate was not accepted.";
        if ("ConnectException".equals(type) || "NoRouteToHostException".equals(type)) return "No network.";
        return "The connection failed.";
    }
}
