package meridian.update.setup;

import java.util.Collection;
import java.util.Map;

/**
 * The owner's yes to mobile data: for good (the family's switch mobile-data, core/settings), or for one setup. The one for a setup lasts until it ends: also over a stop for something only the owner
 * can do (install Termux, a permission), because what follows is the same download. After that the next setup asks again.
 * It lives in memory only; a restart of Core forgets it. Before, one tap allowed every later setup for good.
 */
public final class MobileData {
    /** the detail of a step that waits for Wi-Fi or for that yes (core-page.js shows its button by it) */
    public static final String WAITS = "mobile";
    private boolean allowed;

    public synchronized void allow() { allowed = true; }
    /** true: this network costs and the owner has not said yes */
    public synchronized boolean waits(boolean metered) { return metered && !allowed; }
    /** the same with his lasting yes; it holds at home only: abroad the data may cost, so there he is asked */
    public boolean waits(boolean metered, boolean always, boolean roaming) { return waits(metered) && !(always && !roaming); }
    /** a run ended; needs: what its steps still wait for (empty: it is done, or it failed) */
    public synchronized void ended(Collection<String> needs) {
        for (String n : needs) if (!WAITS.equals(n)) return;
        allowed = false;
    }

    /** what the owner is asked: each part that is not on the phone with its bytes (0: not known); null: Core has not looked yet */
    public static String question(Map<String, Long> parts, boolean roaming) {
        StringBuilder b = new StringBuilder();
        long all = 0;
        if (parts != null) for (Map.Entry<String, Long> p : parts.entrySet()) {
            all += p.getValue(); b.append("\n• ").append(p.getKey()).append(p.getValue() > 0 ? ": " + size(p.getValue()) : ": size not known");
        }
        return "You are on mobile data. " + (parts == null ? "How much there is to download is not known yet."
                : parts.isEmpty() ? "Nothing large is left to download." : "To download" + (all > 0 ? ", about " + size(all) : "") + ":" + b)
            + (roaming ? "\nYou are roaming: it may cost extra." : "")
            + "\n\nWait for Wi-Fi: setup goes on by itself when the phone is on Wi-Fi.";
    }
    static String size(long bytes) {
        if (bytes < 1_000_000) return Math.max(1, bytes / 1000) + " KB";
        long mb = (bytes + 500_000) / 1_000_000;
        return mb < 1000 ? mb + " MB" : (mb / 100) / 10.0 + " GB";
    }
}
