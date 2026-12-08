package meridian.hardware.system;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** The old SysReadTest's cases, unchanged. */
public final class SysFilesTest {
    @Test public void theOldSysReadCasesAllPass() throws Exception { assertEquals(0, SysFilesOld.run()); }
}
