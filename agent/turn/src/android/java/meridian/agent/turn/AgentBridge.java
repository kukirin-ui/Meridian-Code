package meridian.agent.turn;

import android.content.Context;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import meridian.front.shell.Page;
import org.json.JSONObject;

/**
 * The page's agentStart and agentCancel, written in Java from the old shell's smali (Deck.agentStart, agentCancel; the
 * runnables E and D; MainActivity.m): each turn on its own thread named agent-ID; agent-status, agent-token (sent at
 * most every 60 ms unless 256 characters wait) and agent-done events with the old shapes.
 */
public final class AgentBridge {
    final Context ctx; final Page page; final AgentExecutor executor;
    final ConcurrentHashMap<String, AtomicBoolean> running = new ConcurrentHashMap<>();

    public AgentBridge(Context ctx, Page page, AgentExecutor executor) { this.ctx = ctx.getApplicationContext(); this.page = page; this.executor = executor; }

    /** m: the local settings (local_llm: maxTokens 64-2048, default 768; temperature 0-1.5, default 0.4) added as "local" */
    String withLocal(String json) {
        try {
            JSONObject o = new JSONObject(json == null ? "{}" : json);
            android.content.SharedPreferences p = ctx.getSharedPreferences("local_llm", 0);
            int mt = Math.max(64, Math.min(2048, p.getInt("maxTokens", 768)));
            float t = Math.max(0f, Math.min(1.5f, p.getFloat("temperature", 0.4f)));
            o.put("local", new JSONObject().put("maxTokens", mt).put("temperature", (double) t));
            return o.toString();
        } catch (Exception e) { return json; }
    }

    public String start(final String json) {
        final String id = "t" + Long.toString(System.nanoTime(), 36);
        final AtomicBoolean stop = new AtomicBoolean(false);
        running.put(id, stop);
        new Thread(() -> {
            String result;
            try {
                result = executor.runTurn(withLocal(json), new AgentEvents() {
                    final StringBuilder buf = new StringBuilder(); long last;
                    public boolean cancelled() { return stop.get(); }
                    public void status(String t) { page.event("agent-status", "id", id, "text", t); }
                    public void token(String t) {
                        buf.append(t); long now = System.currentTimeMillis();
                        if (now - last > 60 || buf.length() > 256) { last = now; page.event("agent-token", "id", id, "text", buf.toString()); buf.setLength(0); }
                    }
                });
            } catch (Throwable t) { result = "{\"ok\":false,\"error\":\"fail\",\"message\":\"agent crashed\"}"; }
            finally { running.remove(id); }
            try { page.event("agent-done", "id", id, "result", new JSONObject(result)); }
            catch (Exception e) { page.event("agent-done", "id", id); }
        }, "agent-" + id).start();
        return id;
    }

    /** the turn stops at its next step; a Parallel request it waits on ends at once */
    public void cancel(String id) {
        AtomicBoolean s = id == null ? null : running.get(id);
        if (s != null) s.set(true);
        ParallelWait.cancelAll();
    }
}
