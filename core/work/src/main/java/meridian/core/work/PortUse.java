package meridian.core.work;

import java.util.HashMap;
import java.util.Map;
import java.util.function.BooleanSupplier;

import meridian.engine.router.Router;

/**
 * Process-local record of which loopback model ports have an active Core request (WorkService.PORT_USE) and the
 * atomic idle-check-and-stop guard used by CorePorts.stopIfIdle. All mutations and the final idle check + stop
 * transition share this monitor so a request arriving between the initial IN_USE check and stop-port never loses
 * its port; the network probe runs outside the monitor so slow probes never stall other requests.
 */
public final class PortUse {
    private final Map<String, Integer> inUse = new HashMap<>();

    public synchronized void acquire(String jobKey, int port) {
        if (jobKey == null || jobKey.isEmpty() || port <= 0) return;
        inUse.put(jobKey, port);
    }

    public synchronized void release(String jobKey) {
        if (jobKey == null) return;
        inUse.remove(jobKey);
    }

    public synchronized boolean isInUse(int port) {
        return port > 0 && inUse.containsValue(port);
    }

    public synchronized boolean isInUseByOther(int port, String me) {
        if (port <= 0) return false;
        for (Map.Entry<String, Integer> e : inUse.entrySet()) {
            if (e.getValue() == port && !e.getKey().equals(me)) return true;
        }
        return false;
    }

    /**
     * Stops a port only if it is UP and genuinely idle. Returns true if stopped or already down, false if busy.
     */
    public boolean stopIfIdle(int port, Router.Probe probe, Runnable onDown, BooleanSupplier stopAction) {
        if (port <= 0 || probe == null || stopAction == null) return false;
        if (isInUse(port)) return false;
        Router.Health h = probe.look(port);
        if (h == Router.Health.DOWN) {
            synchronized (this) {
                if (inUse.containsValue(port)) return false;
                if (onDown != null) onDown.run();
                return true;
            }
        }
        if (h != Router.Health.UP) return false;
        synchronized (this) {
            if (inUse.containsValue(port)) return false;
            return stopAction.getAsBoolean();
        }
    }
}
