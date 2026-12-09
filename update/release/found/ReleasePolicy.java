// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/app/meridian/core/update/ReleasePolicy.java, whole file (lines 1-67)
package app.meridian.core.update;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.Locale;

/** Version and hash rules shared by the manual update button and family installs. */
public final class ReleasePolicy {
    private ReleasePolicy() {}

    public static boolean isNewer(int remoteVersionCode, int localVersionCode) {
        return remoteVersionCode > localVersionCode;
    }

    public static boolean sha256Matches(byte[] data, String expectedHex) {
        if (data == null) return false;
        try {
            return sha256Hex(data).equals(normalizeHex(expectedHex));
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean sha256FileMatches(File file, String expectedHex) {
        if (file == null || !file.isFile()) return false;
        try {
            return sha256File(file).equals(normalizeHex(expectedHex));
        } catch (Exception e) {
            return false;
        }
    }

    public static String sha256File(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[64 * 1024];
        try (InputStream in = new FileInputStream(file)) {
            int n;
            while ((n = in.read(buf)) > 0) digest.update(buf, 0, n);
        }
        return toHex(digest.digest());
    }

    public static String sha256Hex(byte[] data) throws Exception {
        return toHex(MessageDigest.getInstance("SHA-256").digest(data));
    }

    public static String normalizeHex(String expectedHex) {
        if (expectedHex == null) return "";
        return expectedHex.trim().toLowerCase(Locale.US).replace(" ", "").replace(":", "");
    }

    public static String formatSize(long bytes) {
        if (bytes >= 1_000_000_000L) return String.format(Locale.US, "%.2f GB", bytes / 1_000_000_000.0);
        if (bytes >= 1_000_000L) return String.format(Locale.US, "%.1f MB", bytes / 1_000_000.0);
        if (bytes >= 1_000L) return String.format(Locale.US, "%.0f KB", bytes / 1_000.0);
        return bytes + " B";
    }

    private static String toHex(byte[] dig) {
        StringBuilder sb = new StringBuilder(dig.length * 2);
        for (byte b : dig) sb.append(String.format(Locale.US, "%02x", b));
        return sb.toString();
    }
}
