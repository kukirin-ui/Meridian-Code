package meridian.fixer.modelrepair;

/**
 * The port to the models: a job is asked, text comes back. The fixer knows nothing else about them. Core's routing table
 * picks the server for the job (a seat, or a chain: the first that is up and free); starting a line, waking it, its build,
 * its settings and its memory are each port's own station in the engine. A test plugs in a model that answers from a list.
 */
public interface ModelJob {
    /** what the model is asked */
    final class Request {
        public final Role role; public final String system, user, grammar; public final double temperature; public final int maxTokens; public final long deadline;
        public Request(Role role, String system, String user, String grammar, double temperature, int maxTokens, long deadline) {
            this.role = role; this.system = system; this.user = user; this.grammar = grammar; this.temperature = temperature; this.maxTokens = maxTokens; this.deadline = deadline;
        }
    }
    /** what came back, and who said it (for the records: "fix:qwen2.5-coder-1.5b", "custom") */
    final class Answer {
        public final String text, model;
        public Answer(String text, String model) { this.text = text == null ? "" : text; this.model = model == null ? "" : model; }
    }
    /** no answer: why, in words the owner can act on (the line is down, it went away mid-answer, it was late) */
    final class NoAnswer extends Exception {
        private static final long serialVersionUID = 1L;
        public NoAnswer(String why) { super(why); }
    }

    Answer ask(Request r) throws NoAnswer;
}
