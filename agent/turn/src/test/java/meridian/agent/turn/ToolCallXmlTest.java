package meridian.agent.turn;

import static org.junit.Assert.*;

import java.util.List;
import org.junit.Test;

/** The forms the old shell read from a model's text, and what the owner then sees. */
public final class ToolCallXmlTest {
    static String calls(String s) {
        StringBuilder b = new StringBuilder();
        for (ToolCallXml.ParsedToolCall c : ToolCallXml.parseToolCallXml(s)) b.append(c.name).append(' ').append(c.arguments).append(';');
        return b.toString();
    }

    @Test public void everyFormTheOldShellRead() {
        assertEquals("calculate {\"expression\":\"2+2\"};", calls("Sure <tool_call>{\"name\":\"calculate\",\"arguments\":{\"expression\":\"2+2\"}}</tool_call> ok"));
        assertEquals("fetch_url {\"url\":\"https://x.org\"};", calls("<tool name=\"fetch_url\">{\"url\":\"https://x.org\"}</tool>"));
        assertEquals("get_current_time {};", calls("<tool name='get_current_time'></tool>"));
        assertEquals("remember_fact {\"value\":\"likes tea\"};", calls("<tool_call><name>remember_fact</name><arguments>likes tea</arguments></tool_call>"));
        assertEquals("calculate {\"e\":1};", calls("<function=calculate>{\"e\":1}</function>"));
        assertEquals("calculate {\"e\":2};", calls("\u273fFUNCTION\u273f calculate \u273fARGS\u273f {\"e\":2}"));
        assertEquals("ask_user {\"q\":\"x\"};", calls("```json\n{\"tool\":\"ask_user\",\"parameters\":{\"q\":\"x\"}}\n```"));
        assertEquals("update_plan {\"steps\":[]};", calls("I will {\"name\":\"update_plan\",\"arguments\":{\"steps\":[]}} now"));
        assertEquals("", calls("a bare {\"name\":\"rm_rf\",\"arguments\":{}} is not a known tool"));
        assertEquals("one call, not two", "calculate {\"e\":1};", calls("<tool_call>{\"name\":\"calculate\",\"arguments\":{\"e\":1}}</tool_call> {\"name\":\"calculate\",\"arguments\":{\"e\":1}}"));
        assertEquals("", calls(null)); assertEquals("", calls(""));
    }

    @Test public void theOwnerSeesTheTextWithoutTheBlocks() {
        assertEquals("Before\n\nafter", ToolCallXml.scrubToolBlocks("Before\n\n\n<tool_call>{\"name\":\"x\"}</tool_call>\n\n\n\nafter"));
        assertEquals("Text", ToolCallXml.scrubToolBlocks("Text <tool_call>{\"name\":\"x\" never closed"));
        assertEquals("keep ```json\n{\"a\":1}\n``` this", ToolCallXml.scrubToolBlocks("keep ```json\n{\"a\":1}\n``` this"));
        assertEquals("x  y", ToolCallXml.scrubToolBlocks("x <function=calculate>{}</function> y"));
        assertEquals("", ToolCallXml.scrubToolBlocks(null));
        List<ToolCallXml.ParsedToolCall> c = ToolCallXml.parseToolCallXml("<tool_call>{\"name\":\"calculate\",\"arguments\":\"1+1\"}</tool_call>");
        assertEquals("{\"value\":\"1+1\"}", c.get(0).arguments); assertEquals("json_" + "calculate".hashCode(), c.get(0).id);
    }
}
