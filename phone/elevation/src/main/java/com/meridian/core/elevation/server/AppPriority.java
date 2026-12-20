// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation.server;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Shell-uid priority changes. These are the commands {@code shell} can actually run.
 * CPU and GPU clocks are not in this list.
 */
public final class AppPriority {
    private static final Pattern PKG = Pattern.compile(
            "^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z][a-zA-Z0-9_]*)+$");

    public enum Level { HIGH, NORMAL }

    public static final class Step {
        public final String label;
        public final String[] argv;

        public Step(String label, String[] argv) {
            this.label = label;
            this.argv = argv;
        }
    }

    public static final class Outcome {
        public final String label;
        public final int exit;
        public final String stdout;
        public final String stderr;

        public Outcome(String label, int exit, String stdout, String stderr) {
            this.label = label;
            this.exit = exit;
            this.stdout = stdout == null ? "" : stdout;
            this.stderr = stderr == null ? "" : stderr;
        }
    }

    public static final class Report {
        public final int exit;
        public final String stdout;
        public final String stderr;

        public Report(int exit, String stdout, String stderr) {
            this.exit = exit;
            this.stdout = stdout == null ? "" : stdout;
            this.stderr = stderr == null ? "" : stderr;
        }
    }

    private AppPriority() {}

    public static boolean validPackage(String pkg) {
        return pkg != null && pkg.length() <= 200 && PKG.matcher(pkg).matches();
    }

    public static Level parse(String raw) {
        if ("high".equals(raw)) return Level.HIGH;
        if ("normal".equals(raw)) return Level.NORMAL;
        return null;
    }

    public static List<Step> steps(String pkg, Level level) {
        switch (level) {
            case HIGH:
                return high(pkg);
            case NORMAL:
                return normal(pkg);
            default:
                Level unused = level;
                throw new IllegalStateException("unhandled " + unused);
        }
    }

    public static Report combine(List<Outcome> outcomes) {
        StringBuilder body = new StringBuilder();
        int ok = 0;
        int worst = 0;
        int count = outcomes == null ? 0 : outcomes.size();
        if (outcomes != null) {
            for (Outcome outcome : outcomes) {
                if (outcome.exit == 0) ok++;
                else if (outcome.exit > worst) worst = outcome.exit;
                body.append(outcome.label).append(" — exit ").append(outcome.exit).append('\n');
                append(body, outcome.stdout);
                append(body, outcome.stderr);
            }
        }
        int exit = ok > 0 ? 0 : (worst == 0 ? 1 : worst);
        return new Report(exit, ok + " of " + count + " accepted\n" + body, "");
    }

    private static List<Step> high(String pkg) {
        List<Step> steps = new ArrayList<>();
        steps.add(standby(pkg, "active"));
        steps.add(activityStandby(pkg, "active"));
        steps.add(new Step("doze whitelist", new String[]{
                "cmd", "deviceidle", "whitelist", "+" + pkg}));
        steps.add(new Step("game mode performance", gameMode("performance", pkg)));
        steps.add(appops(pkg, "RUN_IN_BACKGROUND", "allow"));
        steps.add(appops(pkg, "RUN_ANY_IN_BACKGROUND", "allow"));
        return Collections.unmodifiableList(steps);
    }

    private static List<Step> normal(String pkg) {
        List<Step> steps = new ArrayList<>();
        steps.add(new Step("doze whitelist remove", new String[]{
                "cmd", "deviceidle", "whitelist", "-" + pkg}));
        steps.add(new Step("game mode standard", gameMode("standard", pkg)));
        steps.add(standby(pkg, "working_set"));
        steps.add(activityStandby(pkg, "working_set"));
        steps.add(appops(pkg, "RUN_IN_BACKGROUND", "default"));
        steps.add(appops(pkg, "RUN_ANY_IN_BACKGROUND", "default"));
        return Collections.unmodifiableList(steps);
    }

    /** Android refuses game mode for apps not marked as games; report that as skipped. */
    private static String[] gameMode(String mode, String pkg) {
        return new String[]{"sh", "-c", "out=$(cmd game mode " + mode + " " + pkg
                + " 2>&1); rc=$?; case \"$out\" in *\"not of game type\"*) echo \"skipped: not a game app\"; exit 0;; esac; echo \"$out\"; exit $rc"};
    }

    private static Step standby(String pkg, String bucket) {
        return new Step("standby " + bucket, new String[]{
                "am", "set-standby-bucket", pkg, bucket});
    }

    private static Step activityStandby(String pkg, String bucket) {
        return new Step("activity standby " + bucket, new String[]{
                "cmd", "activity", "set-standby-bucket", pkg, bucket});
    }

    private static Step appops(String pkg, String op, String mode) {
        return new Step(op + " " + mode, new String[]{
                "cmd", "appops", "set", pkg, op, mode});
    }

    private static void append(StringBuilder body, String chunk) {
        if (chunk == null) return;
        String text = chunk.trim();
        if (text.isEmpty()) return;
        body.append(text).append('\n');
    }
}
