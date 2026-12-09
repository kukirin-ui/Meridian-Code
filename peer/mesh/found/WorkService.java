// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java lines 373-392 (remoteModelFallback)
    private JSONObject remoteModelFallback(String jobKey, String app, String id, String body, long t0) throws Exception {
        JSONObject started = CoreRuntime.peerModelStart(body, 3000L);
        String taskId = started.optString("taskId", "");
        if (taskId.isEmpty()) throw new IllegalStateException("Paired Core did not return task id");
        REMOTE_TASKS.put(jobKey, taskId);
        if (!LIVE.containsKey(jobKey)) { CoreRuntime.peerModelCancel(taskId, 3000L); throw new InterruptedException("Cancelled"); }
        long deadline = System.currentTimeMillis() + 12 * 60 * 1000L;
        while (System.currentTimeMillis() < deadline) {
            if (!LIVE.containsKey(jobKey)) { CoreRuntime.peerModelCancel(taskId, 3000L); throw new InterruptedException("Cancelled"); }
            JSONObject result;
            try { result = CoreRuntime.peerModelPoll(taskId, 4000L); }
            catch (Exception pollFailure) { try { CoreRuntime.peerModelCancel(taskId, 3000L); } catch (Throwable ignored) { } throw pollFailure; }
            String state = result.optString("state", "unknown");
            if ("done".equals(state) || "error".equals(state) || "cancelled".equals(state) || "unknown".equals(state)) return result;
            put(this, app, id, "running", "http", "Remote inference " + state, 0, "", System.currentTimeMillis() - t0);
            try { Thread.sleep(750); } catch (InterruptedException e) { Thread.currentThread().interrupt(); CoreRuntime.peerModelCancel(taskId, 3000L); throw e; }
        }
        CoreRuntime.peerModelCancel(taskId, 3000L);
        throw new java.net.SocketTimeoutException("Remote inference timed out after 12 minutes");
    }
