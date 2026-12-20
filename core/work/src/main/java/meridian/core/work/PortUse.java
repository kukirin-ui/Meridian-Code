package meridian.core.work;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.BooleanSupplier;

import meridian.engine.router.Router;

/**
 * Process-local record of which loopback model ports have an active Core request (WorkService.PORT_USE) and the
 * atomic idle-check-and-stop guard used by CorePorts.stopIfIdle. All state transitions share this monitor so a
 * request arriving between the initial IN_USE check and stop-port never loses its port, while both the network
 * probe and stop-port itself execute outside the monitor: stopIfIdle only marks the port as stopping under the
 * monitor, runs stop-port outside, and clears stopping + notifyAll() in finally. Requests acquiring that stopping
 * port wait cleanly until the stop finishes; operations on all other ports never block.
 */
public final class PortUse {
    private final Map<String, Integer> inUse = new HashMap<>();
    private final Set<Integer> stopping = new HashSet<>();

    /**
     * Marks jobKey as actively using port. If port is currently being stopped, waits cleanly until that stop
     * finishes before claiming the port. Returns true if acquired, false for invalid arguments or if interrupted
     * while waiting.
     */
    public synchronized boolean acquire(String jobKey, int port) {
        if (jobKey == null || jobKey.isEmpty() || port <= 0) return false;
        while (stopping.contains(port)) {
            try {
                wait();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        inUse.put(jobKey, port);
        return true;
    }

    public synchronized void release(String jobKey) {
        if (jobKey == null) return;
        inUse.remove(jobKey);
    }

    public synchronized boolean isInUse(int port) {
        return port > 0 && inUse.containsValue(port);
    }

    public synchronized boolean isStopping(int port) {
        return port > 0 && stopping.contains(port);
    }

    public synchronized boolean isInUseByOther(int port, String me) {
        if (port <= 0) return false;
        for (Map.Entry<String, Integer> e : inUse.entrySet()) {
            if (e.getValue() == port && !e.getKey().equals(me)) return true;
        }
        return false;
    }

    /**
     * Stops a port only if it is UP and genuinely idle. Returns true if stopped or already down, false if busy
     * or already being stopped. Both probe and stopAction execute outside this monitor.
     */
    public boolean stopIfIdle(int port, Router.Probe probe, Runnable onDown, BooleanSupplier stopAction) {
        if (port <= 0 || probe == null || stopAction == null) return false;
        synchronized (this) {
            if (inUse.containsValue(port) || stopping.contains(port)) return false;
        }
        Router.Health h = probe.look(port);
        if (h == Router.Health.DOWN) {
            synchronized (this) {
                if (inUse.containsValue(port) || stopping.contains(port)) return false;
            }
            if (onDown != null) onDown.run();
            return true;
        }
        if (h != Router.Health.UP) return false;
        synchronized (this) {
            if (inUse.containsValue(port) || stopping.contains(port)) return false;
            stopping.add(port);
        }
        try {
            return stopAction.getAsBoolean();
        } finally {
            synchronized (this) {
                stopping.remove(port);
                notifyAll();
            }
        }
    }
}
