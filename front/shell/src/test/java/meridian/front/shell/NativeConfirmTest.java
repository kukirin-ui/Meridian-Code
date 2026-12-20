package meridian.front.shell;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import org.junit.Test;

/** ownPath rules: Meridian's own folders pass, escapes and outside paths do not. */
public class NativeConfirmTest {
    @Test public void ownFoldersPass() {
        assertTrue(com.meridian.shell.NativeConfirm.ownPath("$HOME/meridian-library/lessons/a.md"));
        assertTrue(com.meridian.shell.NativeConfirm.ownPath("$HOME/.meridian/keys.env"));
        assertTrue(com.meridian.shell.NativeConfirm.ownPath("$HOME/meridian-sandbox/coder/1"));
        assertTrue(com.meridian.shell.NativeConfirm.ownPath("$HOME/meridian-vpn.conf"));
        assertTrue(com.meridian.shell.NativeConfirm.ownPath("/data/data/com.termux/files/home/.meridian/x"));
    }

    @Test public void escapesAndOutsideFail() {
        assertFalse(com.meridian.shell.NativeConfirm.ownPath("$HOME/meridian-library/../secrets"));
        assertFalse(com.meridian.shell.NativeConfirm.ownPath("$HOME/other/file"));
        assertFalse(com.meridian.shell.NativeConfirm.ownPath("/etc/passwd"));
        assertFalse(com.meridian.shell.NativeConfirm.ownPath(null));
        assertFalse(com.meridian.shell.NativeConfirm.ownPath(""));
    }
}
