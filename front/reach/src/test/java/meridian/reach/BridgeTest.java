package meridian.reach;

public final class BridgeTest {
    private BridgeTest() { }
    public static void all() {
        Run.ok(BridgeGate.refuse("https://evil.example/", "state", "{}") != null, "a foreign page is refused");
        Run.ok(BridgeGate.refuse(Name.PAGE, "eval", "{}").indexOf("does not do that") >= 0, "an unknown call is refused");
        char[] big = new char[10001];
        java.util.Arrays.fill(big, 'a');
        Run.ok(BridgeGate.refuse(Name.PAGE, "state", new String(big)).indexOf("too large") >= 0, "a large argument is refused");
        Run.ok(BridgeGate.refuse(Name.PAGE, "state", "{}") == null, "Reach's own page may ask for its state");
        Run.ok(Net.hostOf("https://Example.com:443/a?x=1").equals("example.com"), "the host is the host, in lower case");
        try { Net.hostOf("https://user:pass@example.com/a"); Run.ok(false, "a password in the address is refused"); }
        catch (IllegalArgumentException e) { Run.ok(true, "a password in the address is refused"); }
        Run.ok("Reach".equals(Name.TITLE) && "0.1.0".equals(Name.VERSION), "the name and the version live in one place");
    }
}
