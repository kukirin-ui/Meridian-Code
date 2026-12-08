package meridian.agent.turn;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * When a turn runs tools, nudges, or answers, written in Java from the old shell's smali (agent/AgentTurnPolicy, After,
 * RoundPlan, TurnProgress). The directives are the old words.
 */
public final class AgentTurnPolicy {
    private AgentTurnPolicy() { }

    public static final String ARTIFACT_NUDGE_DIRECTIVE = "The user asked for a file deliverable and none was created. Call create_artifact now with the complete content through the function-calling interface. Do not paste the document into the chat as text — return it via the tool.";
    public static final String COST_CAP_DIRECTIVE = "The per-turn cost cap in Settings has been reached, so no more tools can run. Answer the user's original question now in full, using the results above. Where a part of the request still needed more lookups, say briefly what is missing. Do not call any tools.";
    public static final String NUDGE_DIRECTIVE = "You described a tool call in prose but did not invoke it. Call the tool now through the function-calling interface. Do not say you will call it — call it.";
    public static final String TERMINAL_DIRECTIVE = "You just ran tools and have the results above. Now answer the user's original question in full using those results. Do not call any more tools, do not say you cannot answer, and do not repeat the tool output verbatim — write a clear, complete reply.";
    public static final String ASK_USER = "ask_user", CALCULATE = "calculate", CREATE_ARTIFACT = "create_artifact", FETCH_URL = "fetch_url", GET_CURRENT_TIME = "get_current_time",
        NULLCLOUD = "nullcloud", RECALL_MEMORIES = "recall_memories", REMEMBER_FACT = "remember_fact", RUN_ON_PARALLEL = "run_on_parallel", UPDATE_PLAN = "update_plan";
    public static final int DEFAULT_COST_CAP_CENTS = 25, DEFAULT_STEP_BUDGET = 16, FREE_PLAN_ROUNDS = 3, MAX_STEP_BUDGET = 24, MIN_STEP_BUDGET = 4;
    public static final long TOKENS_PER_USD_WITHOUT_COST = 2000000L;

    private static final Pattern FIRST_PERSON = Pattern.compile("\\b(let me|i'll|i will|i'm going to|i am going to|i need to)\\b.{0,48}\\b(search|look(?:\\s+\\w+){0,2}\\s+up|check\\s+(?:online|the\\s+web)|google|browse|fetch|call|run)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern PROGRESSIVE = Pattern.compile("^\\W*(searching|checking online|looking (that|this|it) up|browsing the web|fetching)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern NAMED = Pattern.compile("\\b(update_plan|calculate|get_current_time|fetch_url|create_artifact|remember_fact|recall_memories|ask_user|run_on_parallel|nullcloud)\\b");

    public enum After { RUN_CALLS, NUDGE_ONCE, START_TERMINAL, FINISH }

    public static final class RoundPlan {
        public final List<String> toolNames; public final boolean terminal; public final String terminalDirective;
        public RoundPlan(List<String> toolNames, boolean terminal, String terminalDirective) { this.toolNames = toolNames; this.terminal = terminal; this.terminalDirective = terminalDirective; }
    }

    public static final class TurnProgress {
        public boolean artifactCreated, costCapped, nudged, terminalStarted;
        public int freePlanRoundsUsed, toolRounds;
    }

    /** after the model answered: calls run (unless the answer round has started), prose that only promised a tool is nudged once */
    public static After afterModel(TurnProgress p, String text, int calls, boolean toolsOffered, boolean anyProse) {
        if (calls > 0) return p.terminalStarted ? After.FINISH : After.RUN_CALLS;
        if (text != null && !text.trim().isEmpty()) {
            if (!p.terminalStarted && !p.nudged && p.toolRounds == 0 && toolsOffered && (anyProse || strictToolPromise(text))) return After.NUDGE_ONCE;
            return After.FINISH;
        }
        return p.terminalStarted ? After.FINISH : After.START_TERMINAL;
    }

    /** the owner asked for a file */
    public static boolean artifactExpected(String s) {
        if (s == null) return false;
        s = s.toLowerCase(Locale.US);
        return s.contains("docx") || s.contains("xlsx") || s.contains("pdf") || s.contains("spreadsheet") || s.contains("word document")
            || (s.contains("make") && (s.contains("file") || s.contains("document") || s.contains("excel")));
    }

    public static String costCapNote(double usd) { return "_Further tool use stopped at the per-turn cost cap of $" + String.format(Locale.US, "%.2f", usd) + " (Settings)._"; }

    /** the cap (in dollars, 0 or less: none) against the known cost, or, without one, 2,000,000 tokens a dollar */
    public static boolean costCapReached(Double cost, long tokens, double capUsd) {
        if (capUsd <= 0) return false;
        if (cost != null) return cost >= capUsd;
        return tokens >= (long) (capUsd * 2000000.0);
    }

    /** tools while steps are left and neither the answer round nor the cost cap has started; then the answer round */
    public static RoundPlan planRound(TurnProgress p, int budget, List<String> tools) {
        budget = Math.max(4, Math.min(24, budget));
        boolean stepsLeft = p.toolRounds < budget;
        if (!p.terminalStarted && stepsLeft && !p.costCapped) return new RoundPlan(tools, false, null);
        String d = null;
        if (!p.terminalStarted) d = p.costCapped ? COST_CAP_DIRECTIVE : TERMINAL_DIRECTIVE;
        return new RoundPlan(tools, true, d);
    }

    /** a round of only update_plan calls is free three times */
    public static boolean roundCountsTowardBudget(List<String> names, int freePlanRoundsUsed) {
        boolean onlyPlan = !names.isEmpty();
        for (String n : names) if (!UPDATE_PLAN.equals(n)) { onlyPlan = false; break; }
        if (names.isEmpty()) onlyPlan = false;
        return !onlyPlan || freePlanRoundsUsed >= 3;
    }

    public static List<String> stableToolList(boolean fetch, boolean parallel) {
        List<String> l = new ArrayList<>();
        l.add(UPDATE_PLAN); l.add(GET_CURRENT_TIME); l.add(CALCULATE); l.add(REMEMBER_FACT); l.add(RECALL_MEMORIES); l.add(CREATE_ARTIFACT); l.add(ASK_USER);
        if (fetch) l.add(FETCH_URL);
        if (parallel) l.add(RUN_ON_PARALLEL);
        return l;
    }

    /** text of at most 600 characters that names a tool or says it is about to look something up */
    public static boolean strictToolPromise(String s) {
        if (s == null || s.trim().isEmpty()) return false;
        if (s.length() > 600) return false;
        return NAMED.matcher(s).find() || FIRST_PERSON.matcher(s).find() || PROGRESSIVE.matcher(s).find();
    }
}
