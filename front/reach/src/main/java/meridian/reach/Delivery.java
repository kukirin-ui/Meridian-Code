package meridian.reach;

/**
 * Where an outbox row goes. Plain Java so a test sees the method, the namespace and the value.
 * A check-in is published fresh. Anything else goes out as the payload Core was given, or stays.
 */
public final class Delivery {
    public static final class Order {
        public final String method, namespace, value, error;
        public Order(String method, String namespace, String value, String error) {
            this.method = method; this.namespace = namespace; this.value = value; this.error = error;
        }
    }

    private Delivery() { }

    /** checkin publishes a fresh check-in. handover logs the payload unchanged. Anything else is an error and stays. */
    public static Order order(String op, String payload, String freshCheckIn) {
        if ("checkin".equals(op)) {
            if (freshCheckIn == null || freshCheckIn.length() == 0) return new Order(null, null, null, "There is no check-in to send.");
            return new Order("pub", "port.tlm.app.reach", freshCheckIn, null);
        }
        if ("handover".equals(op)) return new Order("log", "port.evr.log", payload == null ? "" : payload, null);
        return new Order(null, null, null, "Reach does not know where to send " + op + ".");
    }
}
