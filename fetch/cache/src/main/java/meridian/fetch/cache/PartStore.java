package meridian.fetch.cache;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Reader;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

/**
 * NullCloud's fetched pages on the phone, kept in parts: a page of any size is written as files "id.0", "id.1", ... of at
 * most {@code part} characters each, so each part fits one string through the WebView bridge. Moved here from the Studio
 * (NcStudio's get, part, drop, cache and clear), unchanged in behaviour:
 * <ul>
 *   <li>an id is 1 to 64 of {@code A-Z a-z 0-9 _ -}; anything else is refused (no path can be named);</li>
 *   <li>a part that is missing or unreadable reads as "";</li>
 *   <li>the store is full when the free space under it is below {@code reserve} (the floor Core's Survival Mode keeps).</li>
 * </ul>
 */
public final class PartStore {
    public static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");

    private final File dir;
    private final int part;
    private final long reserve;

    public PartStore(File dir, int part, long reserve) {
        this.dir = dir;
        this.part = part;
        this.reserve = reserve;
        dir.mkdirs();
    }

    public File dir() { return dir; }
    public int partChars() { return part; }

    public static boolean validId(String id) { return id != null && ID.matcher(id).matches(); }

    /** less free space under the store than the reserve */
    public boolean nearlyFull() { return dir.getUsableSpace() < reserve; }

    /** write part k of a body (the first {@code len} characters of buf) */
    public void write(String id, int k, char[] buf, int len) throws IOException {
        if (!validId(id) || k < 0) throw new IOException("bad id");
        Writer wr = new OutputStreamWriter(new FileOutputStream(new File(dir, id + "." + k)), StandardCharsets.UTF_8);
        try { wr.write(buf, 0, len); } finally { wr.close(); }
    }

    /** part k of a body, or "" when there is none */
    public String part(String id, int k) {
        if (!validId(id) || k < 0) return "";
        File f = new File(dir, id + "." + k);
        if (!f.isFile()) return "";
        try {
            Reader r = new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8);
            StringBuilder s = new StringBuilder((int) Math.min(f.length(), part * 2L));
            char[] b = new char[16384];
            int n;
            try { while ((n = r.read(b)) > 0) s.append(b, 0, n); } finally { r.close(); }
            return s.toString();
        } catch (IOException e) {
            return "";
        }
    }

    /** delete every part of one body */
    public void drop(String id) {
        if (!validId(id)) return;
        File[] fs = dir.listFiles();
        if (fs != null) for (File f : fs) if (f.getName().startsWith(id + ".")) f.delete();
    }

    /** {files, bytes, free} */
    public long[] stats() {
        long bytes = 0;
        int files = 0;
        File[] fs = dir.listFiles();
        if (fs != null) for (File f : fs) { bytes += f.length(); files++; }
        return new long[] { files, bytes, dir.getUsableSpace() };
    }

    /** delete every body; the bytes freed */
    public long clear() {
        long bytes = 0;
        File[] fs = dir.listFiles();
        if (fs != null) for (File f : fs) { bytes += f.length(); f.delete(); }
        return bytes;
    }
}
