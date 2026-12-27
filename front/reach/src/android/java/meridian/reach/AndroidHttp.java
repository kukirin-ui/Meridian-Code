package meridian.reach;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** The one class in Reach that opens a connection. Every other call goes through Net. */
public final class AndroidHttp implements Net.Transport {
    @Override public Net.Response exchange(String method, String url, byte[] body, int deadlineMs) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(deadlineMs);
            c.setReadTimeout(deadlineMs);
            c.setInstanceFollowRedirects(false);
            c.setRequestMethod(method);
            if (body != null) {
                c.setDoOutput(true);
                OutputStream out = c.getOutputStream();
                try { out.write(body); } finally { out.close(); }
            }
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            byte[] got = read(in);
            return new Net.Response(code, got, c.getHeaderField("Retry-After"));
        } catch (Exception e) {
            return new Net.Response(0, new byte[0], null);
        } finally { if (c != null) c.disconnect(); }
    }

    private static byte[] read(InputStream in) throws Exception {
        if (in == null) return new byte[0];
        try {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            int n, total = 0;
            while ((n = in.read(b)) >= 0) {
                total += n;
                if (total > 1000000) break;
                buf.write(b, 0, n);
            }
            return buf.toByteArray();
        } finally { in.close(); }
    }
}
