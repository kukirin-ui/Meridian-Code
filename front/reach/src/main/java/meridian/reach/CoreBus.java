package meridian.reach;

/** What Reach needs from Core. Fake-core and the real provider both speak this. */
public interface CoreBus {
    boolean installed();
    boolean up();
    /** The port's data as JSON, or null when Core has none or is away. */
    String read(String port);
    /** Null when the check-in was accepted, otherwise the reason. */
    String publish(String port, String json);
    /** Null when this outbox row was accepted. The same id a second time is still null, and does nothing. */
    String deliver(String op, String payload);
}
