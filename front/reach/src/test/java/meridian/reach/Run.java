package meridian.reach;

/** Every JVM test. A failure is a line that starts with FAIL, and a non-zero exit. */
public final class Run {
    static int pass, fail;
    public static void ok(boolean cond, String name) {
        if (cond) { pass++; System.out.println("PASS " + name); }
        else { fail++; System.out.println("FAIL " + name); }
    }
    public static void main(String[] args) {
        try {
            SchemaTest.all();
            GrantTest.all();
            NetTest.all();
            CoreTest.all();
            AskTest.all();
            BridgeTest.all();
            RepairTest.all();
            M12Test.all();
            StartsTest.all();
        } catch (Throwable t) {
            fail++;
            System.out.println("FAIL runner threw");
            t.printStackTrace(System.out);
        }
        System.out.println(pass + " passed, " + fail + " failed");
        System.exit(fail == 0 ? 0 : 1);
    }
}
