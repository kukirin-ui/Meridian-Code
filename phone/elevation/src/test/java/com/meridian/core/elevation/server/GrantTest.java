package com.meridian.core.elevation.server;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class GrantTest {
    @Test(timeout = 30000)
    public void parallelGetsItsTwoVmPermissionsAsArgv() {
        Grant.Plan p = Grant.plan("grant", Grant.PARALLEL, Grant.CUSTOM_VM);
        assertNull(p.refused);
        assertArrayEquals(new String[] { "pm", "grant", "com.meridian.parallel", "android.permission.USE_CUSTOM_VIRTUAL_MACHINE" }, p.argv);
        assertArrayEquals(new String[] { "pm", "revoke", "com.meridian.parallel", "android.permission.MANAGE_VIRTUAL_MACHINE" },
            Grant.plan("revoke", Grant.PARALLEL, Grant.MANAGE_VM).argv);
    }

    @Test(timeout = 30000)
    public void anythingElseIsRefusedWithTheReason() {
        String[][] bad = {
            { "grant", "com.meridian.chat", Grant.CUSTOM_VM },
            { "grant", Grant.PARALLEL, "android.permission.WRITE_SECURE_SETTINGS" },
            { "grant", Grant.PARALLEL + "; reboot", Grant.CUSTOM_VM },
            { "grant", null, null },
            { "reset-permissions", Grant.PARALLEL, Grant.CUSTOM_VM },
        };
        for (String[] b : bad) {
            Grant.Plan p = Grant.plan(b[0], b[1], b[2]);
            assertNull(String.join(" ", String.valueOf(b[0]), String.valueOf(b[1]), String.valueOf(b[2])), p.argv);
            assertNotNull(p.refused);
        }
    }
}
