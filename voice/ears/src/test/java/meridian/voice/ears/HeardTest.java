package meridian.voice.ears;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public final class HeardTest {
    @Test public void theTextCannotLeaveItsString() {
        assertEquals("it\\'s a \\\\ b c \\u003c/script>", Heard.escape("it's a \\ b\nc </script>"));
        assertEquals("if(window.meridianMesh&&window.meridianMesh.onSpeech){window.meridianMesh.onSpeech('hi',true);}", Heard.call("hi", true));
        assertEquals("", Heard.escape(null));
    }
}
