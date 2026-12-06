// found: clean-meridian@26d29d4 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 612-613 (WAKING)
    /* ---------------------------------------------------------------- 3.0.37 the Framework: Core starts model servers */
    private static final Map<Integer, Long> WAKING = new ConcurrentHashMap<Integer, Long>();

// found: clean-meridian@26d29d4 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 614-620 (wake)
    /** a "wake" job: start one server (a port, or a job's first port Core may start); the script's output is the result */
    private void wake(String app, String id, String jobOrPort) {
        String eng = FamilyDataProvider.portData(this, "prm.engine", null);
        int port = Residency.portOf(jobOrPort, eng);
        if (port == 0) { begin(app, id, label(app) + " model start"); fail(app, id, "Core does not start \"" + jobOrPort + "\": it is no model server Core may start (Chat › Tweaks › Framework)."); return; }
        termux(app, id, Residency.wakeScript(port, eng));
    }

// found: clean-meridian@26d29d4 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 621-646 (wakeWait)
    /** starts one server once (a second job for it waits for the same start) and waits until it answers; false when it did
     *  not (nothing to start it with, no memory: it stays down; or the wait ran out or the job was cancelled) */
    private boolean wakeWait(String app, String id, int port, String eng, java.util.List<String> tried) {
        long t0 = System.currentTimeMillis();
        Long since = WAKING.get(port);
        if (since == null || t0 - since > Residency.WAKE_MS) {
            WAKING.put(port, t0);
            termuxAllowed();
            String e = runTermux(Residency.wakeScript(port, eng), null);
            if (e != null) { WAKING.remove(port); tried.add(port + " not started: " + e); return false; }
        }
        Gate g = new Gate(port); String key = app + ":" + id; GATES.put(key, g);
        try {
            boolean seen = false;
            while (System.currentTimeMillis() - t0 < Residency.WAKE_MS && !g.cancelled) {
                try { Thread.sleep(1500); } catch (InterruptedException ie) { break; }
                ModelGate.Health h = PROBE.look(port);
                if (h == ModelGate.Health.UP || h == ModelGate.Health.BUSY) { tried.add(port + " started by Core"); return true; }
                if (h == ModelGate.Health.LOADING) seen = true;
                /* never came up at all: no start script, no memory or a model that failed; the job goes on without it */
                if (!seen && System.currentTimeMillis() - t0 > 45_000L) { tried.add(port + " did not start (Chat › Tweaks › Framework)"); return false; }
            }
            tried.add(port + (g.cancelled ? " start left: the job was cancelled" : " still loading after " + (Residency.WAKE_MS / 1000) + " s"));
            return false;
        } finally { GATES.remove(key); WAKING.remove(port); }
    }
