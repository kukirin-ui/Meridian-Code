package meridian.lab.vm;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.IOException;
import java.util.Map;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class LabTest {
    @Rule public TemporaryFolder tmp = new TemporaryFolder();

    @Test(timeout = 30000)
    @SuppressWarnings("unchecked")
    public void aFailedDownloadIsShownAndNothingIsCalledReady() throws Exception {
        File dir = tmp.newFolder();
        Lab lab = new Lab(dir, u -> { throw new IOException("no network"); }, new MachineTest.Fake(), MachineTest.INLINE);
        assertFalse(lab.ready());
        assertTrue(lab.prepare());
        Map<String, Object> g = (Map<String, Object>) lab.status().get("guest");
        assertEquals(Boolean.FALSE, g.get("ready"));
        assertEquals(Boolean.FALSE, g.get("preparing"));
        assertTrue(((String) g.get("error")).contains("no network"));
        assertEquals(Guest.KERNEL.bytes + Guest.INITRD.bytes, g.get("total"));
        assertEquals(0, dir.list().length);
    }

    @Test(timeout = 30000)
    public void theSpecBootsThePreparedFiles() throws Exception {
        File dir = tmp.newFolder();
        Lab lab = new Lab(dir, u -> { throw new IOException("unused"); }, new MachineTest.Fake(), MachineTest.INLINE);
        Machine.Spec s = lab.spec();
        assertEquals(new File(dir, Guest.IMAGE).getPath(), s.kernel);
        assertEquals(new File(dir, Guest.INITRD.name).getPath(), s.initrd);
        assertTrue(s.params.contains("console=ttyS0"));
        assertTrue(Guest.KERNEL.url.startsWith("https://") && Guest.INITRD.url.startsWith("https://"));
    }

    @Test(timeout = 30000)
    public void aVmStartsOnlyWhenAvfIsReadyAndTheGuestIsThere() throws Exception {
        File dir = tmp.newFolder();
        Lab lab = new Lab(dir, u -> { throw new IOException("unused"); }, new MachineTest.Fake(), MachineTest.INLINE);
        assertEquals(Probe.State.NEEDS_GRANT.why, lab.whyNot(Probe.State.NEEDS_GRANT));
        assertTrue(lab.whyNot(Probe.State.READY).startsWith("Download the test guest"));
        for (Guest.File f : Guest.FILES) java.nio.file.Files.write(new File(dir, f.name).toPath(), new byte[(int) f.bytes]);
        java.nio.file.Files.write(new File(dir, Guest.IMAGE).toPath(), new byte[1]);
        assertEquals(null, lab.whyNot(Probe.State.READY));
        lab.machine.start(lab.spec());
        assertTrue(lab.whyNot(Probe.State.READY).startsWith("A VM is already"));
    }
}
