package meridian.reach;

/** What Reach needs from Core. Fake-core and the real provider both speak this. */
public interface CoreBus {
    boolean installed();
    boolean up();
    /** The port's data as JSON, or null when Core has none or is away. */
    String read(String port);
    /** Null when the check-in was accepted, otherwise the reason. */
    String publish(String port, String json);
    /**
     * Null when Core accepted this post. The same id a second time is still null, and does nothing.
     * method is pub or log, namespace is the port's full name, value is the payload Core was given.
     */
    String post(long id, String method, String namespace, String value);
}
