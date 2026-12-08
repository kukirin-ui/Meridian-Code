package meridian.cloud.platforms;

import java.util.Arrays;
import java.util.List;

/**
 * The online providers the old Chat shell knew, written in Java from its smali (d0, c0): their API base and default
 * model; "custom" is the owner's own base. Groq's retired models fall back to its default.
 */
public final class Providers {
    private Providers() { }

    public static final class Provider {
        public final String id, base, model;
        Provider(String id, String base, String model) { this.id = id; this.base = base; this.model = model; }
    }

    static final Provider[] ALL = {
        new Provider("groq", "https://api.groq.com/openai/v1", "openai/gpt-oss-120b"),
        new Provider("openrouter", "https://openrouter.ai/api/v1", "openai/gpt-oss-120b:free"),
        new Provider("mistral", "https://api.mistral.ai/v1", "mistral-small-2603"),
        new Provider("cerebras", "https://api.cerebras.ai/v1", "gpt-oss-120b"),
        new Provider("nvidia", "https://integrate.api.nvidia.com/v1", "nvidia/nemotron-3-super-120b-a12b"),
        new Provider("openai", "https://api.openai.com/v1", "gpt-6-luna"),
        new Provider("xai", "https://api.x.ai/v1", "grok-4.3"),
    };
    static final List<String> GROQ_RETIRED = Arrays.asList("llama-3.3-70b-versatile", "llama-3.1-8b-instant", "meta-llama/llama-4-scout-17b-16e-instruct", "qwen/qwen3-32b");

    /** a */
    public static Provider of(String id) { for (Provider p : ALL) if (p.id.equals(id)) return p; return null; }

    /** b: a provider with a key slot */
    public static boolean known(String id) { return "custom".equals(id) || of(id) != null; }

    /** c: the model to ask: the given one (trimmed), else the provider's default; a retired Groq model becomes Groq's default */
    public static String model(String id, String model) {
        Provider p = of(id);
        model = model == null ? "" : model.trim();
        if (model.isEmpty() && p != null) model = p.model;
        if ("groq".equals(id) && GROQ_RETIRED.contains(model)) model = p.model;
        return model;
    }
}
