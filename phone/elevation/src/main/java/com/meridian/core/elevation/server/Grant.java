package com.meridian.core.elevation.server;

import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Core's typed grant: one runtime or development permission given to (or taken back from) one Meridian app through
 * {@code pm grant} / {@code pm revoke}, as argv and never through sh. Only the pairs below are allowed, so the helper's
 * shell-user power is not a general "grant anything" switch.
 * <ul>
 * <li>android.permission.MANAGE_VIRTUAL_MACHINE and USE_CUSTOM_VIRTUAL_MACHINE to Parallel (lab/vm): AVF does not give
 *     them to a sideloaded app, and pm grant gives them "for development purposes" (framework-virtualization README,
 *     https://android.googlesource.com/platform/packages/modules/Virtualization/+/refs/heads/main/libs/framework-virtualization/README.md).</li>
 * </ul>
 */
public final class Grant {
    private Grant() { }

    public static final String MANAGE_VM = "android.permission.MANAGE_VIRTUAL_MACHINE";
    public static final String CUSTOM_VM = "android.permission.USE_CUSTOM_VIRTUAL_MACHINE";
    public static final String PARALLEL = "com.meridian.parallel";

    /** package -> the permissions it may be given */
    static final java.util.Map<String, Set<String>> ALLOWED = Collections.singletonMap(PARALLEL,
        Collections.unmodifiableSet(new LinkedHashSet<>(Arrays.asList(MANAGE_VM, CUSTOM_VM))));

    /** The command to run, or why not (argv null). */
    public static final class Plan {
        public final String[] argv;
        public final String refused;
        Plan(String[] argv, String refused) { this.argv = argv; this.refused = refused; }
    }

    /** op is "grant" or "revoke". */
    public static Plan plan(String op, String pkg, String permission) {
        if (!"grant".equals(op) && !"revoke".equals(op)) return new Plan(null, "op must be grant or revoke");
        Set<String> may = ALLOWED.get(pkg == null ? "" : pkg);
        if (may == null) return new Plan(null, "no permission may be granted to " + pkg + " through Core");
        if (permission == null || !may.contains(permission))
            return new Plan(null, permission + " may not be granted to " + pkg + " through Core; allowed: " + may);
        return new Plan(new String[] { "pm", op, pkg, permission }, null);
    }
}
