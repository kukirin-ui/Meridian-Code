package meridian.fixer.ladder;

import meridian.fixer.checks.ReadOnlyGuard;

/**
 * One rung of the fix ladder: what it changes, why, its risk and permissions, the command, how it is verified and how it
 * is undone. Levels, from the smallest to the strongest: INSPECT (only reads), REPAIR, RECONFIGURE, ADVANCED (recovery).
 * An INSPECT rung whose command is not read-only is moved up to REPAIR: it changes something, so it must be reviewed.
 */
public final class Fix {
    public enum Level { INSPECT, REPAIR, RECONFIGURE, ADVANCED }

    public final String title, changes, why, risk, perms, cmd, verify, undo;
    public final Level level;
    /** the cause this rung claims to fix (a Fix claims a cause; a Risk never does) */
    public final String causeId;

    public Fix(Level level, String causeId, String title, String changes, String why, String risk, String perms, String cmd, String verify, String undo) {
        String c = cmd == null ? "" : cmd;
        boolean demote = level == Level.INSPECT && !c.isEmpty() && !ReadOnlyGuard.readOnly(c);
        this.level = demote ? Level.REPAIR : level;
        this.changes = demote ? "This command is not on the read-only allowlist; review the command before running it." : nz(changes);
        this.risk = demote && (risk == null || risk.isEmpty() || "none".equals(risk)) ? "low" : nz(risk);
        this.causeId = nz(causeId); this.title = nz(title); this.why = nz(why); this.perms = nz(perms);
        this.cmd = c; this.verify = nz(verify); this.undo = nz(undo);
        if (this.title.isEmpty()) throw new IllegalArgumentException("a fix needs a title");
    }
    private static String nz(String s) { return s == null ? "" : s; }
}
