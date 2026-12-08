// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 648-653 (termux)
    /* ---------------------------------------------------------------- Termux jobs; TermuxDone writes the result */
    private void termux(final String app, final String id, final String script) {
        begin(app, id, label(app) + " job in Termux");
        put(this, app, id, "running", "termux", "", 0, "", 0);
        POOL.execute(new Runnable() { public void run() { termuxAllowed(); termuxStart(app, id, script); } });
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 655-669 (termuxStart)
    private void termuxStart(String app, String id, String script) {
        try {
            Intent done = new Intent(this, TermuxDone.class).putExtra("app", app).putExtra("id", id);
            PendingIntent pi = PendingIntent.getBroadcast(this, REQ.getAndIncrement(), done, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
            Intent run = new Intent("com.termux.RUN_COMMAND").setClassName("com.termux", "com.termux.app.RunCommandService")
                .putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash")
                .putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[] { "-c", script })
                .putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home")
                .putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
                .putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", pi);
            startService(run);
        } catch (Throwable t) {
            fail(app, id, "Termux did not take the job (" + t.getMessage() + "). Allow Meridian Core to run Termux commands in Android settings.");
        }
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 676-726 (termuxStream)
    private void termuxStream(final String app, final String id, final String script) {
        begin(app, id, label(app) + " job in Termux");
        put(this, app, id, "running", "termux", "", 0, "", 0);
        final String key = app + ":" + id;
        POOL.execute(new Runnable() { public void run() {
            final ServerSocket ss;
            final String token;
            try {
                ss = new ServerSocket(0, 2, InetAddress.getByName("127.0.0.1"));
                ss.setSoTimeout(30000);
                byte[] b = new byte[16]; new SecureRandom().nextBytes(b);
                StringBuilder t = new StringBuilder(); for (byte x : b) t.append(String.format("%02x", x)); token = t.toString();
                termuxAllowed();
                String err = runTermux(WRAP + ss.getLocalPort(), new String[] { "meridian", script, token });
                if (err != null) { try { ss.close(); } catch (Throwable ignored) { } fail(app, id, err); return; }
            } catch (Throwable t) { fail(app, id, "Core could not open the job's channel (" + t.getMessage() + ")."); return; }
            long t0 = System.currentTimeMillis();
            StringBuilder sb = new StringBuilder();
            int code = -1; String err = "";
            boolean hadPid = false;
            Socket so = null;
            try {
                BufferedReader rd = null;
                for (int i = 0; i < 3 && rd == null; i++) {   // only the job's own connection counts
                    so = ss.accept(); so.setSoTimeout(0);
                    BufferedReader r = new BufferedReader(new InputStreamReader(so.getInputStream(), "UTF-8"));
                    if (token.equals(r.readLine())) rd = r; else { try { so.close(); } catch (Throwable ignored) { } so = null; }
                }
                if (rd == null) throw new java.io.IOException("wrong token");
                String first = rd.readLine();
                if (first != null && first.startsWith("pid ")) { try { PIDS.put(key, Integer.parseInt(first.substring(4).trim())); hadPid = true; } catch (Throwable ignored) { } }
                else if (first != null) sb.append(first).append('\n');
                char[] buf = new char[8192]; int n; long last = 0;
                while ((n = rd.read(buf)) > 0) {
                    sb.append(buf, 0, n);
                    if (sb.length() > CAP * 2) sb.delete(0, sb.length() - CAP);
                    long now = System.currentTimeMillis();
                    if (now - last > 250) { last = now; put(WorkService.this, app, id, "running", "termux", tail(sb), 0, "", now - t0); }
                }
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("\nexit (\\d+)\\s*$").matcher(sb);
                if (m.find()) code = Integer.parseInt(m.group(1));
            } catch (java.net.SocketTimeoutException t) {
                err = "Termux did not start the job. Open Termux once, then try again.";
            } catch (Throwable t) { err = t.getClass().getSimpleName() + ": " + t.getMessage(); }
            finally { try { if (so != null) so.close(); } catch (Throwable ignored) { } try { ss.close(); } catch (Throwable ignored) { } }
            boolean cancelled = hadPid && !PIDS.containsKey(key);
            PIDS.remove(key);
            put(WorkService.this, app, id, err.length() > 0 ? "error" : cancelled ? "cancelled" : "done", "termux", tail(sb), code, err, System.currentTimeMillis() - t0);
            end(app, id);
        } });
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 673-674 (WRAP)
    /* $1 = the script, $2 = the token. The inner sh prints its pid, then becomes bash (same pid), so cancel can stop it. */
    private static final String WRAP = "{ printf '%s\\n' \"$2\"; { sh -c 'printf \"pid %s\\n\" $$; exec env DEBIAN_FRONTEND=noninteractive DEBCONF_NONINTERACTIVE_SEEN=true bash -c \"$1\"' meridian \"$1\"; } 2>&1; printf '\\nexit %s\\n' $?; } | /system/bin/toybox nc 127.0.0.1 ";

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 672-672 (CAP)
    private static final int CAP = 40000;

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 394-404 (cancel)
    private void cancel(String app, String id) {
        Gate g = GATES.get(app + ":" + id);
        if (g != null) { g.cancelled = true; synchronized (g) { g.notifyAll(); } }
        String key = app + ":" + id;
        HttpURLConnection c = LIVE.remove(key);
        if (c != null) try { c.disconnect(); } catch (Throwable ignored) { }
        String remote = REMOTE_TASKS.remove(key);
        if (remote != null) try { CoreRuntime.peerModelCancel(remote, 3000L); } catch (Throwable ignored) { }
        Integer pid = PIDS.remove(app + ":" + id);
        if (pid != null) runTermux("kill -TERM " + pid + " 2>/dev/null; pkill -TERM -P " + pid + " 2>/dev/null; true", null);
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 753-756 (termuxEnded)
    static void termuxEnded(Context c, String app, String id) {
        RUNNING.remove(app + ":" + id);
        if (self != null) self.done();
    }
