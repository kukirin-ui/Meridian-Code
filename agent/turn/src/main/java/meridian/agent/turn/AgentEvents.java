package meridian.agent.turn;

/** What a turn tells the page while it runs, and whether the owner stopped it (agent/AgentEvents, AgentEvents$1). */
public interface AgentEvents {
    boolean cancelled();
    void status(String text);
    void token(String text);

    AgentEvents NONE = new AgentEvents() {
        public boolean cancelled() { return false; }
        public void status(String t) { }
        public void token(String t) { }
    };
}
