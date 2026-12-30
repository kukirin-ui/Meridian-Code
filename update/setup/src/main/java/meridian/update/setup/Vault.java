package meridian.update.setup;

import java.io.Closeable;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A second copy of what Core downloaded, in Termux's home (~/.meridian/vault/NAME). Android empties an app's own files when
 * the app is removed or its data is cleared; Termux's stay. So what was downloaded once comes back without the internet.
 *
 * The files travel over a socket on 127.0.0.1 that Core opens for one run of a script: the script asks for a file by its name
 * and gets it (keep), or says its name and sends it (bring). Only files on the list have an answer. What comes back is
 * checked by its receiver (size and SHA-256), because a socket on this phone can be reached by any app.
 */
public final class Vault implements Closeable {
    /** gets a file that came back; it must check it, and throws when it is not the right one */
    public interface Taker { void take(String name, InputStream in) throws Exception; }

    private final Map<String, File> files; private final Taker taker;
    private final ServerSocket ss;
    private final String token;
    private final List<String> moved = Collections.synchronizedList(new ArrayList<>());
    private volatile String why = "";

    /** taker null: the files go out to Termux; else they come in from there */
    public Vault(Map<String, File> files, Taker taker) throws IOException {
        for (String n : files.keySet()) if (!n.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,120}")) throw new IOException("a file name the vault does not take: " + n);
        this.files = new LinkedHashMap<>(files); this.taker = taker;
        byte[] tb = new byte[16]; new SecureRandom().nextBytes(tb);
        StringBuilder th = new StringBuilder(32); for (byte b : tb) th.append(String.format("%02x", b));
        this.token = th.toString();
        ss = new ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"));
        Thread t = new Thread(this::serve, "vault"); t.setDaemon(true); t.start();
    }

    /** the names that went over whole */
    public List<String> moved() { synchronized (moved) { return new ArrayList<>(moved); } }
    /** the last thing that went wrong, or "" */
    public String why() { return why; }

    private static final String HEAD = "[ -n \"$BASH_VERSION\" ] || { echo 'VAULT needs bash'; exit 3; }\n";

    /** Termux's half of keep: every file that is not there yet at its size is fetched beside its place, then put there. Prints
     *  "VAULT kept N of M". sizes: name to size. */
    public String keep(String folder, Map<String, Long> sizes) {
        StringBuilder s = new StringBuilder(HEAD).append("d=\"$HOME/.meridian/vault/").append(ok(folder)).append("\"; mkdir -p \"$d\" || exit 3; n=0\n")
            .append("size() { [ -f \"$1\" ] && wc -c < \"$1\" | tr -d ' '; }\n")
            .append("one() { [ \"$(size \"$d/$1\")\" = \"$2\" ] && { n=$((n+1)); return; }\n")
            .append("  exec 3<>/dev/tcp/127.0.0.1/").append(ss.getLocalPort()).append(" || return\n  printf '%s %s\\n' '" + token + "' \"$1\" >&3; cat <&3 > \"$d/$1.part\"; exec 3>&-\n")
            .append("  if [ \"$(size \"$d/$1.part\")\" = \"$2\" ]; then mv -f \"$d/$1.part\" \"$d/$1\" && n=$((n+1)); else rm -f \"$d/$1.part\"; fi; }\n");
        for (Map.Entry<String, Long> e : sizes.entrySet()) s.append("one ").append(ok(e.getKey())).append(' ').append(e.getValue()).append('\n');
        return s.append("echo \"VAULT kept $n of ").append(sizes.size()).append("\"\n").toString();
    }

    /** Termux's half of bring: every file on the list that the vault has at its size is sent. Prints "VAULT sent N of M". */
    public String bring(String folder, Map<String, Long> sizes) {
        StringBuilder s = new StringBuilder(HEAD).append("d=\"$HOME/.meridian/vault/").append(ok(folder)).append("\"; n=0\n")
            .append("one() { [ -f \"$d/$1\" ] && [ \"$(wc -c < \"$d/$1\" | tr -d ' ')\" = \"$2\" ] || return\n")
            .append("  exec 3<>/dev/tcp/127.0.0.1/").append(ss.getLocalPort()).append(" || return\n  { printf '%s %s\\n' '" + token + "' \"$1\"; cat \"$d/$1\"; } >&3 && read -r -t 60 a <&3 && [ \"$a\" = ok ] && n=$((n+1)); exec 3>&-; }\n");
        for (Map.Entry<String, Long> e : sizes.entrySet()) s.append("one ").append(ok(e.getKey())).append(' ').append(e.getValue()).append('\n');
        return s.append("echo \"VAULT sent $n of ").append(sizes.size()).append("\"\n").toString();
    }

    private static String ok(String n) {
        if (!n.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,120}")) throw new IllegalArgumentException("a name the vault does not take: " + n);
        return n;
    }

    private void serve() {
        while (!ss.isClosed()) {
            try (Socket so = ss.accept()) {
                so.setSoTimeout(60000);
                InputStream in = so.getInputStream(); OutputStream out = so.getOutputStream();
                StringBuilder n = new StringBuilder();
                for (int c; (c = in.read()) >= 0 && c != '\n' && n.length() < 200; ) n.append((char) c);
                String line = n.toString();
                int sp = line.indexOf(' ');
                if (sp <= 0) continue;
                String gotTok = line.substring(0, sp);
                if (!MessageDigest.isEqual(token.getBytes(StandardCharsets.US_ASCII), gotTok.getBytes(StandardCharsets.US_ASCII))) continue;
                String name = line.substring(sp + 1); File f = files.get(name);
                if (f == null) continue;                       /* not on the list: no answer */
                if (taker == null) Files.copy(f.toPath(), out);
                else { taker.take(name, in); out.write("ok\n".getBytes(StandardCharsets.US_ASCII)); }
                out.flush(); moved.add(name);
            } catch (Exception e) { if (!ss.isClosed()) why = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage(); }
        }
    }

    @Override public void close() { try { ss.close(); } catch (IOException e) { why = "the vault's socket did not close"; } }
}
