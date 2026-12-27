package meridian.reach;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** The one class in Reach that opens a connection. Every other call goes through Net. One deadline covers the whole call. */
public final class AndroidHttp implements Net.Transport {
    @Override public Net.Response exchange(String method, String url, byte[] body, int deadlineMs) {
        HttpURLConnection c = null;
        long start = System.nanoTime();
        HttpDeadline deadline = new HttpDeadline(start, deadlineMs);
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            int connect = deadline.remaining(System.nanoTime());
            if (connect == 0) return failed("The connection timed out.");
            c.setConnectTimeout(connect);
            c.setReadTimeout(connect);
            c.setInstanceFollowRedirects(false);
            c.setRequestMethod(method);
            if (body != null) {
                c.setDoOutput(true);
                OutputStream out = c.getOutputStream();
                try { out.write(body); } finally { out.close(); }
            }
            if (deadline.expired(System.nanoTime())) return failed("The connection timed out.");
            c.setReadTimeout(deadline.remaining(System.nanoTime()));
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            return read(c, in, deadline, code);
        } catch (Exception e) {
            return failed(HttpFault.words(e.getClass().getSimpleName(), e.getMessage()));
        } finally { if (c != null) c.disconnect(); }
    }

    private static Net.Response failed(String why) { return new Net.Response(0, new byte[0], null, why); }

    private static Net.Response read(HttpURLConnection c, InputStream in, HttpDeadline deadline, int code) throws Exception {
        if (in == null) return new Net.Response(code, new byte[0], c.getHeaderField("Retry-After"));
        try {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            int n, total = 0;
            while ((n = in.read(b)) >= 0) {
                if (deadline.expired(System.nanoTime())) return failed("The connection timed out.");
                total += n;
                String big = HttpLimit.tooBig(total);
                if (big != null) return failed(big);
                buf.write(b, 0, n);
            }
            return new Net.Response(code, buf.toByteArray(), c.getHeaderField("Retry-After"));
        } finally { in.close(); }
    }
}
