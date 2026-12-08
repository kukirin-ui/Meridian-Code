package meridian.agent.turn;

import java.util.List;
import org.json.JSONObject;

/**
 * A model run inside the app (agent/LocalModelPort). The old shell's in-app engine (llm/b, LlamaNative) shipped without
 * its native library, so it never ran; this app has none either and the shell passes null: a local turn then answers
 * "Local engine is not part of this build." Local models run through Meridian Core.
 */
public interface LocalModelPort {
    String generate(List<String[]> chat, int maxTokens, float temperature, List<String> stops, AgentEvents ev) throws Exception;
    String heatReason();
    String prepare(JSONObject config, AgentEvents ev) throws Exception;
}
