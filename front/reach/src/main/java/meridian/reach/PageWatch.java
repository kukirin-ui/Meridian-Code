package meridian.reach;

/**
 * Which page is loaded. Set when the load starts, not when it finishes, because the page asks for
 * its state as soon as the document is ready. A foreign page clears it.
 */
public final class PageWatch {
    private String url = "";

    public void started(String url) { this.url = BridgeGate.own(url) ? url : ""; }
    public void finished(String url) { started(url); }
    public String url() { return url; }
}
