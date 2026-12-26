package meridian.bus.ports;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import meridian.kernel.json.Json;

import org.junit.Test;
import java.nio.charset.StandardCharsets;

/** The port rules Core enforces before any write to a port (bus/ports/conf/ports.json). */
public class PortRulesTest {
    private static final String ENGINE = "{\"url\":\"http://127.0.0.1:8080/v1\",\"name\":\"Qwen3.5-4B\",\"ctx\":8192,\"mesh\":true}";

    @Test public void familyPackagesMapToApps() {
        assertEquals("chat", PortRules.appOf("com.meridian.chat"));
        assertEquals("gaming", PortRules.appOf("com.meridian.shell.gaming"));
        assertNull(PortRules.appOf("com.example.other"));
        assertNull(PortRules.appOf(null));
    }

    @Test public void onlyTheOwnerPublishes() {
        assertNull(PortRules.check("pub", "prm.engine", "chat", ENGINE));
        assertTrue(PortRules.check("pub", "prm.engine", "nullcloud", ENGINE).contains("does not own"));
        assertTrue(PortRules.check("pub", "cap.now", "gaming", "{\"level\":\"root\",\"shell\":true,\"root\":true}").contains("does not own"));
        assertNull(PortRules.check("pub", "cap.now", "core", "{\"level\":\"root\",\"shell\":true,\"root\":true}"));
    }

    @Test public void perAppPortsBelongToThatApp() {
        assertNull(PortRules.check("pub", "tlm.app.parallel", "parallel", "{\"app\":\"parallel\"}"));
        assertNotNull(PortRules.check("pub", "tlm.app.parallel", "chat", "{\"app\":\"parallel\"}"));
    }

    @Test public void notAFamilyAppWritesNothing() {
        assertEquals("not a family app", PortRules.check("send", "cmd.chat", null, "{\"kind\":\"x\"}"));
    }

    @Test public void undeclaredPortsAreRefused() {
        assertTrue(PortRules.check("pub", "tlm.secret", "chat", "{}").startsWith("undeclared port"));
    }

    @Test public void eachTypeHasItsOperation() {
        assertTrue(PortRules.check("pub", "cmd.gaming", "gaming", "{\"kind\":\"x\"}").contains("use send"));
        assertNull(PortRules.check("send", "cmd.gaming", "chat", "{\"kind\":\"result\",\"from\":\"chat\"}"));
        assertNotNull(PortRules.check("send", "prm.engine", "chat", ENGINE));
        assertNull(PortRules.check("log", "evr.log", "parallel", "{\"what\":\"applied\",\"level\":\"info\"}"));
        assertNotNull(PortRules.check("log", "cmd.chat", "parallel", "{\"what\":\"x\"}"));
    }

    /** Core's reading of the phone: "status" is the heat level. The names of the phone written over it made the rule refuse every reading */
    @Test public void coresPhoneReadingPassesWithTheNamesBesideIt() {
        String names = "{\"model\":\"Galaxy S26\",\"battery\":64}";
        assertNull(PortRules.check("pub", "tlm.phone", "core", "{\"at\":1,\"zones\":[],\"memTotal\":11631000,\"status\":0,\"about\":" + names + ",\"probe\":{\"cpu\":[]}}"));
        assertNull("without the helper", PortRules.check("pub", "tlm.phone", "core", "{\"at\":1,\"zones\":[],\"memTotal\":11631000,\"about\":" + names + "}"));
        assertTrue(PortRules.check("pub", "tlm.phone", "core", "{\"at\":1,\"zones\":[],\"status\":" + names + "}").contains("$.status should be number"));
    }

    @Test public void onlyTheOwnerClearsItsRequests() {
        assertNull(PortRules.check("take", "cmd.gaming", "gaming", null));
        assertTrue(PortRules.check("take", "cmd.gaming", "chat", null).contains("only gaming"));
    }

    @Test public void schemasAreEnforced() {
        assertTrue(PortRules.check("pub", "prm.engine", "chat", "{\"url\":\"x\"}").contains("$.name is missing"));
        assertTrue(PortRules.check("pub", "prm.engine", "chat", "{\"url\":\"x\",\"name\":\"y\",\"ctx\":\"big\"}").contains("$.ctx should be integer"));
        assertTrue(PortRules.check("pub", "prm.engine", "chat", "{\"url\":\"x\",\"name\":\"y\",\"ctx\":1.5}").contains("should be integer"));
        assertTrue(PortRules.check("pub", "prm.engine", "chat", "{\"url\":\"x\",\"name\":\"y\",\"ctx\":-1}").contains("below"));
        assertTrue(PortRules.check("pub", "cap.now", "core", "{\"level\":\"admin\",\"shell\":true,\"root\":true}").contains("not one of"));
        assertTrue(PortRules.check("log", "evr.log", "chat", "[1,2]").contains("should be object"));
        assertNull(PortRules.check("pub", "prm.engine", "chat", "{\"url\":\"x\",\"name\":\"y\",\"extra\":[1,{\"a\":null}]}"));
    }

    @Test public void onlyJsonGetsIn() {
        assertTrue(PortRules.check("log", "evr.log", "chat", "{\"what\":\"x\"").startsWith("not JSON"));
        assertTrue(PortRules.check("log", "evr.log", "chat", "{\"what\":\"x\"} trailing").startsWith("not JSON"));
        assertTrue(PortRules.check("log", "evr.log", "chat", "{\"what\":\"x\",}").startsWith("not JSON"));
        assertNotNull(PortRules.check("pub", "prm.engine", "chat", null));
    }

    @Test public void sizeIsCapped() {
        StringBuilder b = new StringBuilder("{\"what\":\"x\",\"pad\":\"");
        while (b.length() < PortRules.MAX_BYTES + 10) b.append('a');
        assertTrue(PortRules.check("log", "evr.log", "chat", b.append("\"}").toString()).contains("over"));
    }

    @Test public void sizeLimitCountsUtf8BytesNotUtf16CodeUnits() {
        StringBuilder b = new StringBuilder("{\"url\":\"x\",\"name\":\"y\",\"extra\":\"");
        for (int i = 0; i < 17000; i++) b.append("\uD83D\uDE00");
        String json = b.append("\"}").toString();
        assertTrue(json.length() < PortRules.MAX_BYTES);
        assertTrue(json.getBytes(StandardCharsets.UTF_8).length > PortRules.MAX_BYTES);
        assertTrue(PortRules.check("pub", "prm.engine", "chat", json).contains("over 65536"));
    }

    @Test public void keyedPortsTakeOneEntryPerJob() {
        assertTrue(PortRules.keyed("tlm.work.chat"));
        assertNull(PortRules.checkKey("tlm.work.chat", "c1a2:watch-1794879063752"));
        assertTrue(PortRules.checkKey("tlm.work.chat", null).contains("needs a key"));
        assertTrue(PortRules.checkKey("tlm.work.chat", "a/b").contains("needs a key"));
        assertTrue(PortRules.checkKey("prm.engine", "x").contains("no key"));
        assertNull(PortRules.checkKey("prm.engine", null));
        assertNull(PortRules.check("pub", "tlm.work.chat", "core", "{\"state\":\"done\",\"kind\":\"http\",\"text\":\"hi\",\"code\":200}"));
        assertTrue(PortRules.check("pub", "tlm.work.chat", "chat", "{\"state\":\"done\"}").contains("does not own"));
        assertTrue(PortRules.check("pub", "tlm.work.chat", "core", "{\"state\":\"lost\"}").contains("not one of"));
    }

    @Test public void eachPortHasItsOwnSizeLimit() {
        StringBuilder b = new StringBuilder("{\"state\":\"done\",\"text\":\"");
        while (b.length() < 200000) b.append('a');
        String answer = b.append("\"}").toString();
        assertNull(PortRules.check("pub", "tlm.work.chat", "core", answer));             /* a long model answer fits its job port */
        assertTrue(PortRules.check("pub", "prm.engine", "chat", answer).contains("over 65536"));
        assertEquals(900000, PortRules.maxBytes("tlm.work.chat"));
    }

    @Test public void secondBatchOwners() {
        assertNull(PortRules.check("pub", "tlm.watch", "core", "{\"on\":true,\"game\":\"com.game\"}"));
        assertNotNull(PortRules.check("pub", "tlm.watch", "gaming", "{\"on\":true,\"game\":\"\"}"));
        assertNull(PortRules.check("pub", "prm.games", "gaming", "[{\"pkg\":\"com.game\",\"rotate\":true}]"));
        assertTrue(PortRules.check("pub", "prm.games", "gaming", "[{\"rotate\":true}]").contains("pkg is missing"));
        assertNull(PortRules.check("pub", "prm.doctor", "parallel", "{\"net:x\":{\"fixes\":{}}}"));
        assertNotNull(PortRules.check("pub", "prm.doctor", "chat", "{}"));
    }

    @Test public void parserReadsEscapesAndNumbers() {
        Object o = PortRules.parse("{\"s\":\"a\\\"b\\u00e9\\n\",\"n\":-1.5e3,\"t\":true,\"z\":null,\"l\":[]}");
        java.util.Map<?, ?> m = (java.util.Map<?, ?>) o;
        assertEquals("a\"bé\n", m.get("s"));
        assertEquals(-1500.0, ((Number) m.get("n")).doubleValue(), 0);
        assertEquals(Boolean.TRUE, m.get("t"));
        assertTrue(m.containsKey("z") && m.get("z") == null);
    }

    @Test public void parserBoundsNestingWithoutStackOverflow() {
        String accepted = "[".repeat(128) + "0" + "]".repeat(128);
        assertTrue(Json.parse(accepted) instanceof java.util.List);
        String tooDeep = "[".repeat(129) + "0" + "]".repeat(129);
        boolean refused = false;
        try { Json.parse(tooDeep); } catch (IllegalArgumentException expected) { refused = true; }
        assertTrue("parser accepted excessive JSON nesting", refused);

        String objectDepth = "{\"a\":".repeat(129) + "0" + "}".repeat(129);
        refused = false;
        try { Json.parse(objectDepth); } catch (IllegalArgumentException expected) { refused = true; }
        assertTrue("parser accepted excessive object nesting", refused);
    }

    @Test public void parserRejectsNumbersOutsideRfc8259Grammar() {
        for (String number : new String[] { "+1", "01", "-01", ".5", "1.", "1e", "1e+", "--1", "1e9999", "1e-9999" }) {
            boolean refused = false;
            try { Json.parse(number); } catch (IllegalArgumentException expected) { refused = true; }
            assertTrue("accepted invalid JSON number: " + number, refused);
        }
        assertEquals(0.0, ((Number) Json.parse("0")).doubleValue(), 0);
        assertEquals(-1.0, ((Number) Json.parse("-1")).doubleValue(), 0);
        assertEquals(1.25, ((Number) Json.parse("1.25")).doubleValue(), 0);
        assertEquals(100.0, ((Number) Json.parse("1e2")).doubleValue(), 0);
        assertEquals(0.01, ((Number) Json.parse("1E-2")).doubleValue(), 0);
        assertEquals("-0", Json.json(Json.parse("-0")));
        assertEquals(0.0, ((Number) Json.parse("0e-9999")).doubleValue(), 0);
    }

    @Test public void envelopeCarriesSeq() {
        String e = PortRules.envelope(7, 1000, "chat", ENGINE);
        assertEquals(7, PortRules.seqOf(e));
        assertEquals(0, PortRules.seqOf(null));
        assertEquals(0, PortRules.seqOf("garbage"));
        assertTrue(PortRules.parse(e) instanceof java.util.Map);
    }

    /** the phone reading exactly as hardware/system PhoneTlm writes it (fields the apps used to read themselves) */
    @Test public void phoneReadingAsCoreWritesIt() {
        String v = "{\"at\":5,\"zones\":[{\"n\":\"cpu-0\",\"t\":41.5,\"type\":0}],\"cpu\":41.5,\"battery\":34.0,\"status\":2,"
            + "\"memTotal\":11000000,\"memAvail\":4200000,\"swapTotal\":8000000,\"swapFree\":7000000,\"batt\":{\"level\":81,\"status\":2,\"health\":2},"
            + "\"net\":{\"rxBytes\":1,\"txBytes\":2,\"rxPackets\":3,\"txPackets\":4},\"clk\":\"GN|/x|848000\\n\",\"gpuBusy\":37.0,"
            + "\"disk\":{\"dataTotal\":240000000,\"dataFree\":61000000},\"props\":{\"ro.product.model\":\"SM-S938B\"},\"features\":\"fp asimd\"}";
        assertNull(PortRules.check("pub", "tlm.phone", "core", v));
        assertTrue(PortRules.check("pub", "tlm.phone", "chat", v).contains("does not own"));
        assertTrue(PortRules.check("pub", "tlm.phone", "core", v.replace("\"swapFree\":7000000", "\"swapFree\":\"lots\"")).contains("swapFree"));
    }

    /* Self-Test's page hook: kind qa reaches a page only from Core; anyone may answer on evr.qa */
    @Test public void onlyCoreAsksAPageToRunASelfTestCheck() {
        String qa = "{\"kind\":\"qa\",\"id\":\"st-1\",\"check\":\"ping\",\"arg\":\"\"}";
        for (String app : new String[] { "core" }) for (String to : new String[] { "cmd.chat", "cmd.parallel", "cmd.gaming", "cmd.nullcloud" })
            assertNull(to, PortRules.check("send", to, app, qa));
        for (String app : new String[] { "chat", "parallel", "gaming", "nullcloud" })
            assertEquals(app, "only Core sends qa to an app", PortRules.check("send", "cmd.chat", app, qa));
        assertEquals("not a family app", PortRules.check("send", "cmd.chat", null, qa));
        assertNull(PortRules.check("send", "cmd.chat", "parallel", "{\"kind\":\"ask\",\"text\":\"hi\"}"));   /* other kinds: unchanged */
        assertTrue(PortRules.check("send", "cmd.chat", "core", "{\"kind\":\"qa\",\"id\":\"" + new String(new char[41]).replace('\0', 'x') + "\"}").contains("longer than 40"));
        assertNull(PortRules.check("log", "evr.qa", "chat", "{\"id\":\"st-1\",\"check\":\"ping\",\"ok\":true,\"said\":\"chat 4.1\"}"));
        assertTrue(PortRules.check("log", "evr.qa", "chat", "{\"id\":\"st-1\",\"ok\":true}").contains("check is missing"));
    }
}
