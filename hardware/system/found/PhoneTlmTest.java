// found: clean-meridian@5cc46d7 apps/core/android/core/src/test/java/com/meridian/core/work/PhoneTlmTest.java lines 9-28 (PhoneTlmTest)
public final class PhoneTlmTest {
    private static final String OUT = "Cached temperatures:\n"
        + "\tTemperature{mValue=41.0, mType=0, mName=CPU, mStatus=0}\n"
        + "Current temperatures from HAL:\n"
        + "\tTemperature{mValue=49.3, mType=0, mName=CPU, mStatus=0}\n"
        + "\tTemperature{mValue=44.1, mType=1, mName=GPU, mStatus=0}\n"
        + "\tTemperature{mValue=34.0, mType=2, mName=BAT, mStatus=0}\n"
        + "\tTemperature{mValue=0.0, mType=2, mName=SUBBAT, mStatus=0}\n"
        + "MEM\nMemTotal:       11800000 kB\nMemAvailable:    4200000 kB\n"
        + "NETDEV\nInter-|   Receive |  Transmit\n face |bytes packets errs drop fifo frame compressed multicast|bytes packets\n"
        + "    lo:  500 5 0 0 0 0 0 0 500 5 0 0 0 0 0 0\n wlan0: 1000 10 0 0 0 0 0 0 400 4 0 0 0 0 0 0\nrmnet0: 2000 20 0 0 0 0 0 0 600 6 0 0 0 0 0 0\n";

    @Test public void liveReadingsWinAndPassThePortRules() {
        String j = PhoneTlm.json(OUT, 1);
        assertTrue(j, j.contains("\"cpu\":49.3") && j.contains("\"gpu\":44.1") && j.contains("\"battery\":34.0") && j.contains("\"memAvail\":4200000")
            && j.contains("\"net\":{\"rxBytes\":3000,\"txBytes\":1000,\"rxPackets\":30,\"txPackets\":10}"));
        assertNull(PortRules.check("pub", "tlm.phone", "core", j));
    }
    @Test public void nothingReadIsNothingPublished() { assertNull(PhoneTlm.json("no thermal service", 1)); }
}
