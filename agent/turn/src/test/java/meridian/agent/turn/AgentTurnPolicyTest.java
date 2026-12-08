package meridian.agent.turn;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public final class AgentTurnPolicyTest {
    @Test public void qualityAsTheOldShell() {
        assertEquals(AgentQuality.Mode.MAX, AgentQuality.parse("MAX")); assertEquals(AgentQuality.Mode.BALANCED, AgentQuality.parse(null)); assertEquals(AgentQuality.Mode.FAST, AgentQuality.parse("fast"));
        assertEquals(8, AgentQuality.resolve(AgentQuality.Mode.FAST, 16, 0).stepBudget); assertEquals(4, AgentQuality.resolve(AgentQuality.Mode.FAST, 1, 0).stepBudget);
        assertEquals(24, AgentQuality.resolve(AgentQuality.Mode.MAX, 2, 0).stepBudget); assertTrue(AgentQuality.resolve(AgentQuality.Mode.MAX, 2, 0).review);
        assertEquals(24, AgentQuality.resolve(AgentQuality.Mode.BALANCED, 99, 0.5).stepBudget); assertEquals(0.5, AgentQuality.resolve(AgentQuality.Mode.BALANCED, 9, 0.5).minCostCapUsd, 0);
    }

    @Test public void theTurnsSteps() {
        AgentTurnPolicy.TurnProgress p = new AgentTurnPolicy.TurnProgress();
        assertEquals(AgentTurnPolicy.After.RUN_CALLS, AgentTurnPolicy.afterModel(p, "", 2, true, false));
        assertEquals(AgentTurnPolicy.After.NUDGE_ONCE, AgentTurnPolicy.afterModel(p, "Let me search the web for that.", 0, true, false));
        assertEquals(AgentTurnPolicy.After.FINISH, AgentTurnPolicy.afterModel(p, "Paris is the capital.", 0, true, false));
        assertEquals(AgentTurnPolicy.After.START_TERMINAL, AgentTurnPolicy.afterModel(p, "  ", 0, true, false));
        p.terminalStarted = true; assertEquals(AgentTurnPolicy.After.FINISH, AgentTurnPolicy.afterModel(p, "", 1, true, false));
        AgentTurnPolicy.TurnProgress q = new AgentTurnPolicy.TurnProgress();
        assertFalse(AgentTurnPolicy.planRound(q, 16, Collections.emptyList()).terminal);
        q.toolRounds = 4; AgentTurnPolicy.RoundPlan r = AgentTurnPolicy.planRound(q, 1, Collections.emptyList());
        assertTrue(r.terminal); assertEquals(AgentTurnPolicy.TERMINAL_DIRECTIVE, r.terminalDirective);
        q.toolRounds = 0; q.costCapped = true; assertEquals(AgentTurnPolicy.COST_CAP_DIRECTIVE, AgentTurnPolicy.planRound(q, 16, Collections.emptyList()).terminalDirective);
        q.terminalStarted = true; assertNull(AgentTurnPolicy.planRound(q, 16, Collections.emptyList()).terminalDirective);
    }

    @Test public void theSmallRules() {
        assertFalse(AgentTurnPolicy.roundCountsTowardBudget(Arrays.asList("update_plan"), 2));
        assertTrue(AgentTurnPolicy.roundCountsTowardBudget(Arrays.asList("update_plan"), 3));
        assertTrue(AgentTurnPolicy.roundCountsTowardBudget(Arrays.asList("update_plan", "calculate"), 0));
        assertTrue(AgentTurnPolicy.roundCountsTowardBudget(Collections.emptyList(), 0));
        assertTrue(AgentTurnPolicy.costCapReached(0.3, 0, 0.25)); assertFalse(AgentTurnPolicy.costCapReached(null, 499999, 0.25)); assertTrue(AgentTurnPolicy.costCapReached(null, 500000, 0.25));
        assertFalse(AgentTurnPolicy.costCapReached(9.0, 9, 0));
        assertEquals("_Further tool use stopped at the per-turn cost cap of $0.25 (Settings)._", AgentTurnPolicy.costCapNote(0.25));
        assertTrue(AgentTurnPolicy.artifactExpected("make me a file with the list")); assertTrue(AgentTurnPolicy.artifactExpected("as PDF please")); assertFalse(AgentTurnPolicy.artifactExpected("make tea"));
        assertEquals(Arrays.asList("update_plan", "get_current_time", "calculate", "remember_fact", "recall_memories", "create_artifact", "ask_user", "fetch_url"), AgentTurnPolicy.stableToolList(true, false));
        assertTrue(AgentTurnPolicy.strictToolPromise("Fetching the page now")); assertFalse(AgentTurnPolicy.strictToolPromise("x".repeat(601) + " calculate"));
    }
}
