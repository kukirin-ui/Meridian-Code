package meridian.agent.turn;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.function.Function;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * One agent turn, written in Java from the old shell's smali (agent/AgentExecutor, RoundReply): the model answers, the
 * tools it asks for run, and again, until it answers or the steps, the cost cap or the owner stop it; MAX quality has
 * the answer reviewed once. The model is an online one through ChatClient (complete, completeWithTools; given here as
 * functions) or a local one (LocalModelPort; null: none in this app).
 */
public final class AgentExecutor {
    final AgentTools.Phone phone; final Function<String, String> completeWithTools, complete; final LocalModelPort local;

    public AgentExecutor(AgentTools.Phone phone, Function<String, String> completeWithTools, Function<String, String> complete, LocalModelPort local) {
        this.phone = phone; this.completeWithTools = completeWithTools; this.complete = complete; this.local = local;
    }

    static final class RoundReply { final List<ToolCallXml.ParsedToolCall> calls = new ArrayList<>(); String content; long tokens; double costUsd; }

    static String fail(String code, String message) {
        try { return new JSONObject().put("ok", false).put("error", code).put("message", message).toString(); } catch (Exception e) { return "{\"ok\":false}"; }
    }

    static int maxTokens(JSONObject cfg) { return Math.max(64, Math.min(2048, cfg.optInt("maxTokens", 768))); }

    public static String systemPrompt(boolean privateApp, boolean local) {
        String s = "You are Meridian Chat, a careful AI agent on the user's phone. Use tools when they help. Keep plans short via update_plan. Prefer create_artifact for files instead of pasting huge tables. "
            .concat(local ? "You run fully offline on the phone: you cannot browse the web; say so if asked for live information." : "Never invent URLs — fetch_url only works for user-shared or previously returned links.");
        if (!privateApp) s = s + " Follow standard content safety: decline sexual content involving minors, instructions for weapons capable of mass harm, malware or intrusion help, fraud and scams, and content that promotes self-harm or violence; offer a safe alternative when you decline.";
        return s;
    }

    /** the function the model sees for each tool */
    static JSONObject toolDef(String name) throws Exception {
        JSONObject f = new JSONObject().put("name", name), params = new JSONObject().put("type", "object").put("properties", new JSONObject());
        JSONObject p = params.getJSONObject("properties");
        switch (name) {
            case "remember_fact": f.put("description", "Store a short fact in on-device memory."); p.put("fact", str()); break;
            case "calculate": f.put("description", "Evaluate a numeric expression."); p.put("expression", str()); break;
            case "fetch_url": f.put("description", "Fetch a permitted http(s) URL and return readable text."); p.put("url", str()); break;
            case "ask_user": f.put("description", "Ask the user a clarifying question."); p.put("question", str()); break;
            case "update_plan": f.put("description", "Update the visible step checklist. Plan-only rounds are free up to 3 times."); p.put("steps", new JSONObject().put("type", "array")); break;
            case "create_artifact": f.put("description", "Create a PDF, DOCX, or XLSX file from markdown/CSV content."); p.put("kind", str()).put("title", str()).put("content", str()); break;
            case "recall_memories": f.put("description", "Recall on-device memories matching a query."); p.put("query", str()); break;
            case "nullcloud":
                f.put("description", "Ask NullCloud (on-device reader). Use ONLY when the user's message explicitly mentions NullCloud. To read a web page use fetch_url instead. The user confirms first.");
                p.put("mode", str().put("enum", new JSONArray().put("summary").put("facts").put("claims").put("eli5").put("translate").put("ask")))
                 .put("url", str()).put("text", str()).put("question", str()).put("lang", str());
                break;
            case "run_on_parallel": f.put("description", "Ask Parallel to preview a shell command on this phone; it runs only after the user taps Run, then returns the exit code and output."); p.put("command", str()); break;
            case "get_current_time": f.put("description", "Current local date and time on the phone."); break;
            default: f.put("description", name);
        }
        f.put("parameters", params);
        return new JSONObject().put("type", "function").put("function", f);
    }

    static JSONObject str() throws Exception { return new JSONObject().put("type", "string"); }

    static JSONArray toolDefs(List<String> names) throws Exception { JSONArray a = new JSONArray(); for (String n : names) a.put(toolDef(n)); return a; }

    /** text that named tools the model did not call is read for them, and the blocks taken out of the text */
    static void recoverTextCalls(RoundReply r) {
        if (!r.calls.isEmpty() || r.content == null || r.content.isEmpty()) return;
        List<ToolCallXml.ParsedToolCall> c = ToolCallXml.parseToolCallXml(r.content);
        if (!c.isEmpty()) { r.calls.addAll(c); r.content = ToolCallXml.scrubToolBlocks(r.content); }
    }

    static RoundReply onlineReply(JSONObject r) throws Exception {
        RoundReply rr = new RoundReply();
        rr.content = r.optString("content", "");
        JSONArray a = r.optJSONArray("tool_calls");
        if (a != null) for (int i = 0; i < a.length(); i++) {
            JSONObject c = a.getJSONObject(i);
            rr.calls.add(new ToolCallXml.ParsedToolCall(c.optString("id", "c" + i), c.optString("name", ""), c.optString("arguments", "{}")));
        }
        recoverTextCalls(rr);
        JSONObject u = r.optJSONObject("usage");
        if (u != null) rr.tokens = u.optLong("total_tokens", u.optLong("prompt_tokens", 0L) + u.optLong("completion_tokens", 0L));
        rr.costUsd = r.optDouble("costUsd", 0.0);
        return rr;
    }

    RoundReply localRound(JSONArray msgs, String system, JSONArray tools, boolean terminal, JSONObject cfg, AgentEvents ev) throws Exception {
        String sys = terminal ? system : system + LocalPrompt.toolBlock(tools);
        List<String[]> chat = LocalPrompt.toChat(msgs, sys);
        List<String> stops = terminal ? Collections.emptyList() : Collections.singletonList(LocalPrompt.STOP);
        String t = local.generate(chat, maxTokens(cfg), (float) cfg.optDouble("temperature", 0.4), stops, ev);
        RoundReply r = new RoundReply(); r.content = t == null ? "" : t;
        recoverTextCalls(r);
        return r;
    }

    public String runTurn(String json) { return runTurn(json, AgentEvents.NONE); }

    /** {mode, local, messages, provider, baseUrl, model, vpnOnly, quality, stepBudget, maxUsdPerTurn} -> the answer as the old shell wrote it */
    public String runTurn(String json, AgentEvents ev) {
        try {
            JSONObject req = new JSONObject(json == null ? "{}" : json);
            boolean isLocal = "local".equals(req.optString("mode", "online"));
            JSONObject cfg = req.optJSONObject("local") == null ? new JSONObject() : req.optJSONObject("local");
            if (!isLocal) {
                if (req.optBoolean("vpnOnly", false) && !phone.vpnActive()) return fail("vpn-required", "Online requires an active VPN. Connect a VPN, switch to Local, or turn off VPN-only.");
            } else {
                if (local == null) return fail("local-unavailable", "Local engine is not part of this build.");
                String heat = local.heatReason();
                if (heat != null) return fail("too-hot", "Local mode paused: " + heat + ". Let the phone cool down.");
                ev.status("Loading local model…");
                ev.status("Local model ready: " + local.prepare(cfg, ev));
            }
            AgentQuality.Resolved q = AgentQuality.resolve(AgentQuality.parse(req.optString("quality", "balanced")), req.optInt("stepBudget", 16), req.optDouble("maxUsdPerTurn", 0.25));
            double cap = isLocal ? 0.0 : q.minCostCapUsd;
            boolean parallel = !isLocal && phone.parallelTarget() != null;
            List<String> names = AgentTurnPolicy.stableToolList(!isLocal, parallel);
            if (phone.installed("com.meridian.nullcloud")) names.add("nullcloud");
            JSONArray defs = toolDefs(names);
            JSONArray history = req.optJSONArray("messages") == null ? new JSONArray() : req.optJSONArray("messages");
            String system = systemPrompt(phone.packageName().endsWith(".private"), isLocal);
            JSONArray msgs = new JSONArray().put(new JSONObject().put("role", "system").put("content", system));
            for (int i = 0; i < history.length(); i++) msgs.put(history.get(i));
            List<String> userTexts = new ArrayList<>(), urls = new ArrayList<>();
            for (int i = 0; i < msgs.length(); i++) {
                JSONObject m = msgs.optJSONObject(i);
                if (m == null || !"user".equals(m.optString("role"))) continue;
                String c = m.optString("content", ""); userTexts.add(c); urls.addAll(FetchAllowlist.urlsIn(c));
            }
            String lastUser = userTexts.isEmpty() ? "" : userTexts.get(userTexts.size() - 1);
            FetchAllowlist allow = new FetchAllowlist(urls, userTexts);
            AgentPlan plan = new AgentPlan(); WorkLog log = new WorkLog();
            AgentTools tools = new AgentTools(phone, allow, plan, log);
            AgentTurnPolicy.TurnProgress p = new AgentTurnPolicy.TurnProgress();
            long tokens = 0; double cost = 0; String text = "", stopped = null;
            for (int round = 0; round < 40; round++) {
                if (ev.cancelled()) { text = ""; stopped = "Stopped."; break; }
                if (isLocal) { String heat = local.heatReason(); if (heat != null) { text = ""; stopped = "Stopped: " + heat + ". Let the phone cool down."; break; } }
                msgs = ContextCompactor.compact(msgs, isLocal ? 24000 : 100000);
                AgentTurnPolicy.RoundPlan rp = AgentTurnPolicy.planRound(p, q.stepBudget, names);
                if (rp.terminalDirective != null) { msgs.put(new JSONObject().put("role", "system").put("content", rp.terminalDirective)); p.terminalStarted = true; }
                ev.status(rp.terminal ? "Writing the answer…" : "Thinking (step " + (p.toolRounds + 1) + ")…");
                RoundReply r;
                if (isLocal) r = localRound(msgs, system, defs, rp.terminal, cfg, ev);
                else {
                    JSONObject body = new JSONObject().put("provider", req.optString("provider", "openrouter")).put("baseUrl", req.optString("baseUrl", ""))
                        .put("model", req.optString("model", "openai/gpt-4o-mini")).put("vpnOnly", false).put("messages", msgs).put("tools", defs).put("tool_choice", rp.terminal ? "none" : "auto");
                    JSONObject a = new JSONObject(completeWithTools.apply(body.toString()));
                    if (!a.optBoolean("ok", false)) return fail(a.optString("error", "fail"), a.optString("message", "model error"));
                    r = onlineReply(a);
                }
                if (ev.cancelled()) { text = r.content; stopped = "Stopped."; break; }
                List<ToolCallXml.ParsedToolCall> calls = new ArrayList<>();
                for (ToolCallXml.ParsedToolCall c : r.calls) if (!rp.terminal && names.contains(c.name)) calls.add(c);
                String content = r.content;
                tokens += r.tokens; cost += r.costUsd;
                if (!isLocal && AgentTurnPolicy.costCapReached(cost, tokens, cap)) p.costCapped = true;
                boolean wantFile = AgentTurnPolicy.artifactExpected(lastUser) && !p.artifactCreated;
                AgentTurnPolicy.After after = AgentTurnPolicy.afterModel(p, content, calls.size(), !rp.terminal, wantFile);
                if (after == AgentTurnPolicy.After.NUDGE_ONCE) {
                    p.nudged = true;
                    msgs.put(new JSONObject().put("role", "system").put("content", AgentTurnPolicy.artifactExpected(lastUser) && !p.artifactCreated ? AgentTurnPolicy.ARTIFACT_NUDGE_DIRECTIVE : AgentTurnPolicy.NUDGE_DIRECTIVE));
                    continue;
                }
                if (after == AgentTurnPolicy.After.START_TERMINAL) { p.terminalStarted = true; continue; }
                if (after == AgentTurnPolicy.After.FINISH) { text = content; stopped = null; break; }
                JSONArray tc = new JSONArray();
                for (ToolCallXml.ParsedToolCall c : calls)
                    tc.put(new JSONObject().put("id", c.id).put("type", "function").put("function", new JSONObject().put("name", c.name).put("arguments", c.arguments)));
                msgs.put(new JSONObject().put("role", "assistant").put("content", content).put("tool_calls", tc));
                List<String> ran = new ArrayList<>();
                for (ToolCallXml.ParsedToolCall c : calls) {
                    ran.add(c.name);
                    ev.status("Running " + c.name + "…");
                    String out = tools.run(c.name, c.arguments);
                    if ("create_artifact".equals(c.name)) p.artifactCreated = true;
                    for (String u : FetchAllowlist.urlsIn(out)) allow.addUrl(u);
                    msgs.put(new JSONObject().put("role", "tool").put("tool_call_id", c.id).put("name", c.name).put("content", out));
                }
                if (AgentTurnPolicy.roundCountsTowardBudget(ran, p.freePlanRoundsUsed)) p.toolRounds++; else p.freePlanRoundsUsed++;
            }
            if (stopped != null) text = text != null && !AgentTools.blank(text) ? text + "\n\n" + stopped : stopped;
            if (text == null || AgentTools.blank(text)) text = "I could not finish that turn. Try again or raise the step budget.";
            if (p.costCapped && cap > 0) text = text + "\n\n" + AgentTurnPolicy.costCapNote(cap);
            boolean reviewed = false;
            if (q.review && stopped == null && !p.costCapped && text.length() > 80) {
                ev.status("Reviewing…");
                String review = "Review the draft answer against the tool results. If it is correct and complete, reply with exactly REVIEW_OK. Otherwise rewrite the full improved answer.", rv;
                if (isLocal) {
                    List<String[]> chat = new ArrayList<>();
                    chat.add(new String[] { "system", review }); chat.add(new String[] { "user", "QUESTION:\n" + lastUser + "\n\nDRAFT:\n" + text });
                    rv = local.generate(chat, maxTokens(cfg), 0.2f, Collections.emptyList(), AgentEvents.NONE);
                } else {
                    JSONArray m2 = new JSONArray().put(new JSONObject().put("role", "system").put("content", review)).put(new JSONObject().put("role", "user").put("content", "DRAFT:\n" + text));
                    JSONObject body = new JSONObject().put("provider", req.optString("provider", "openrouter")).put("baseUrl", req.optString("baseUrl", "")).put("model", req.optString("model", "openai/gpt-4o-mini")).put("messages", m2);
                    JSONObject a = new JSONObject(complete.apply(body.toString()));
                    rv = a.optBoolean("ok") ? a.optString("content", "") : "";
                }
                if (rv != null && rv.trim().length() > 0 && !rv.trim().startsWith("REVIEW_OK")) text = rv.trim();
                reviewed = true;
            }
            JSONObject out = new JSONObject().put("ok", true).put("content", text).put("plan", plan.toJson()).put("workLog", log.toJson())
                .put("costUsd", cost).put("tokens", tokens).put("artifactPath", tools.lastArtifactPath()).put("reviewed", reviewed).put("mode", isLocal ? "local" : "online");
            if (stopped != null) out.put("stopped", stopped);
            return out.toString();
        } catch (Exception e) { return fail("fail", e.getMessage() == null ? "agent failed" : e.getMessage()); }
    }
}
