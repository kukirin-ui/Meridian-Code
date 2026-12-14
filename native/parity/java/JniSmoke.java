import meridian.kernel.rust.RustCore;

/** Loads the host build of libmeridian_jni through the proposed RustCore class and checks each entry point and error path. */
public final class JniSmoke {
    static void eq(String want, String got) { if (!want.equals(got)) throw new AssertionError(want + " != " + got); System.out.println("ok " + got); }
    public static void main(String[] a) {
        eq("[\"nameerror\",\"or\",\"near\"]", RustCore.call("terms", "{\"q\":\"NameError: \\\"x\\\" OR (y*) NEAR -- \u0107\"}"));
        try (RustCore.Learner l = new RustCore.Learner("{}", "")) {
            eq("{\"decision\":\"ACCEPT\"}", l.call("observe", "{\"turn\":{\"atMs\":1,\"ms\":2000,\"voicedRatio\":0.5,\"levelDb\":-30,\"snrDb\":20,\"clipped\":0,\"pausesMs\":[300],\"decision\":\"ACCEPT\",\"reasons\":[]}}"));
            System.out.println("ok state " + l.call("state", ""));
        }
        try { RustCore.call("mindRank", "{\"caller\":\"chat\",\"actions\":[],\"seed\":1}"); throw new AssertionError("no exception"); }
        catch (IllegalArgumentException e) { eq("actions: 1 to 32 names", e.getMessage()); }
        try { RustCore.learnerCall(987654, "state", ""); throw new AssertionError("no exception"); }
        catch (IllegalArgumentException e) { eq("no learner 987654", e.getMessage()); }
        try { RustCore.call("terms", "not json"); throw new AssertionError("no exception"); }
        catch (IllegalArgumentException e) { System.out.println("ok " + e.getMessage()); }
        System.out.println("JNI smoke: all passed");
    }
}
