package meridian.update.setup;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

import meridian.bus.ports.Ports;

import org.json.JSONObject;

import org.junit.Test;

/** `--check` only looks. The recorded inventory is what a finished phone prints, and the parser reads that line. */
public class InventoryTest {
    static final String SCRIPT = "src/main/resources/termux/meridian-setup.sh";
    static final String BIN = "#!/bin/sh\nexit 0\n";
    static final String MODEL = "model-bytes";
    static final String MODEL_SHA = "357e5d6fafa34d27360fec24b4326d3534905e33c6acdee60198fb078b7b79e5";
    static final String BIN_SHA = "306c6ca7407560340797866e077e053627ad409277d1b9da58106fce4cf717cb";
    static final String[] PORTS = { "8080", "8081", "8082", "8083", "8084", "8085" };
    static final String[][] PKGS = {
        { "llama-cpp", "0.0.1" }, { "python", "3.12.0" }, { "nodejs", "22.0.0" }, { "npm", "12.2.3" },
        { "curl", "8.5.0" }, { "util-linux", "2.39" },
        { "git", "2.48.0" }, { "unzip", "6.0" }, { "rsync", "3.2.5" }, { "libpopt", "1.19" }, { "openssl-tool", "3.6.5" },
        { "openssl", "3.4.0" }, { "vulkan-loader-android", "1.4.0" } };

    static String sample() throws Exception {
        try (InputStream in = InventoryTest.class.getResourceAsStream("/inventory-sample.json")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).trim();
        }
    }

    @Test public void theRecordedSampleParses() throws Exception {
        String line = sample();
        Inventory inv = Inventory.parse(line);
        assertEquals(1, inv.schema);
        assertEquals("4", inv.bundle);
        assertEquals(0, inv.old.size());
        assertEquals("ok", inv.item("pkg:llama-cpp").state);
        assertEquals("0.0.1", inv.item("pkg:llama-cpp").have);
        assertEquals("ok", inv.item("termux:api").state);
        assertNull(inv.item("termux:api").have);
        assertEquals("ok", inv.item("model:embedding").sha);
        assertEquals("Qwen3-Embedding-0.6B-Q8_0.gguf", inv.item("model:embedding").file);
        for (String p : PORTS) assertEquals("ok", inv.item("bin:" + p).state);
        assertEquals(Integer.valueOf(2), inv.item("search:index").cards);
        assertEquals(Integer.valueOf(2), inv.item("search:index").of);
        assertEquals("ok", inv.item("search:up").state);
        Inventory again = Inventory.fromOutput("STEP 1/6 Termux packages\n" + line + "\n");
        assertEquals("4", again.bundle);
        assertEquals(inv.items.size(), again.items.size());
        assertEquals("Qwen3-Embedding-0.6B-Q8_0.gguf", again.item("model:embedding").file);
    }

    /** the Coder's optional tools are listed apart: absent ones never make a phone "not set up", and the report names them */
    @Test public void theCodersToolsAreOptional() throws Exception {
        Inventory inv = Inventory.parse(sample());
        assertEquals(14, inv.tools.size());
        assertEquals("tool:radare2", inv.tools.get(1).id);
        assertEquals("absent", inv.tools.get(1).state);
        for (String n : inv.needs()) assertFalse(n, n.startsWith("tool:"));
        assertTrue("absent tools do not stop ready", inv.ready("4"));
        String sum = inv.summary(Inventory.plain("{\"when_needed\":{\"radare2\":\"Reverse engineering\"}}"));
        assertTrue(sum, sum.contains("of " + inv.items.size() + " parts ok") && sum.contains("absent   tool:radare2 · Reverse engineering") && sum.contains("jadx: turns an APK"));
        Inventory old = Inventory.parse(sample().replaceAll(",\"tools\":\\[.*\\]", ""));
        assertEquals("an inventory from an older setup script has no tools", 0, old.tools.size());
        assertFalse("legacy inventory has toolsChecked=false", old.toolsChecked);
        Inventory emptyTools = Inventory.parse("{\"schema\":1,\"bundle\":\"4\",\"items\":[],\"tools\":[]}");
        assertTrue("explicit empty tools list is checked", emptyTools.toolsChecked);
        assertEquals(0, emptyTools.tools.size());
    }

    @Test public void checkTwiceOnAFinishedPhoneIsTheSameAndAllOk() throws Exception {
        Path tmp = Files.createTempDirectory("setup-ok");
        try {
            Phone phone = finished(tmp);
            String a = phone.check();
            String b = phone.check();
            assertEquals(a, b);
            assertEquals(sample(), a.trim());
            Inventory inv = Inventory.fromOutput(a);
            for (Inventory.Item i : inv.items) assertEquals(i.id, "ok", i.state);
            String before = snap(phone.home);
            phone.check();
            assertEquals(before, snap(phone.home));
        } finally { delete(tmp); }
    }

    @Test public void aFreshPhoneIsUnchangedAndNothingIsInstalled() throws Exception {
        Path tmp = Files.createTempDirectory("setup-new");
        try {
            Phone phone = fresh(tmp);
            String before = snap(phone.home);
            String a = phone.check();
            String b = phone.check();
            assertEquals(a, b);
            assertEquals(before, snap(phone.home));
            Inventory inv = Inventory.fromOutput(a);
            assertNull(inv.bundle);
            assertEquals(0, inv.old.size());
            assertEquals("missing", inv.item("pkg:llama-cpp").state);
            assertEquals("0.0.1", inv.item("pkg:llama-cpp").want);
            assertEquals("missing", inv.item("termux:api").state);
            assertEquals("missing", inv.item("model:embedding").state);
            assertEquals("wrong", inv.item("model:embedding").sha);
            assertEquals("missing", inv.item("bin:8082").state);
            assertEquals("missing", inv.item("search:index").state);
            assertEquals(Integer.valueOf(0), inv.item("search:index").cards);
            assertEquals(Integer.valueOf(2), inv.item("search:index").of);
            assertEquals("down", inv.item("search:up").state);
        } finally { delete(tmp); }
    }

    @Test public void aChangedBinaryIsOldAndALeftoverIsOnlyListed() throws Exception {
        Path tmp = Files.createTempDirectory("setup-old");
        try {
            Phone phone = finished(tmp);
            Files.writeString(phone.home.resolve(".meridian/ports/8082/bin/llama-server"), "nope\n");
            Path boot = phone.home.resolve(".termux/boot/old-start.sh");
            Files.createDirectories(boot.getParent());
            Files.writeString(boot, "boot\n");
            Path retired = phone.home.resolve(".meridian/reranker-8089.sh");
            Files.writeString(retired, "old\n");
            Files.writeString(phone.want, Files.readString(phone.want) + "retired 8089\n");
            String text = phone.check();
            Inventory inv = Inventory.fromOutput(text);
            assertEquals("old", inv.item("bin:8082").state);
            for (String p : PORTS) if (!"8082".equals(p)) assertEquals(p, "ok", inv.item("bin:" + p).state);
            assertEquals(2, inv.old.size());
            assertTrue(inv.old.get(0).path.endsWith("reranker-8089.sh") && inv.old.get(0).bytes == 4);
            assertTrue(inv.old.get(1).path.endsWith("old-start.sh") && inv.old.get(1).bytes == 5);
            assertEquals("left by an older Meridian", inv.old.get(0).what);
            assertEquals("boot\n", Files.readString(boot));
            assertEquals("old\n", Files.readString(retired));
            assertEquals(text, phone.check());
        } finally { delete(tmp); }
    }

    @Test public void theRecordedInventoryBecomesSetupSteps() throws Exception {
        Inventory inv = Inventory.parse(sample());
        List<Inventory.Step> steps = inv.steps();
        assertEquals(inv.items.size(), steps.size());
        assertTrue(inv.ready("4"));
        String asleep = sample().replaceAll("(\"id\":\"search:up\",\"state\":\")ok", "$1down"); assertFalse(asleep.equals(sample()));
        assertTrue("a search server that sleeps is nothing to install", Inventory.parse(asleep).ready("4"));
        assertFalse("an older bundle is not this Core", inv.ready("2"));
        assertEquals(List.of(), inv.needs());
        Inventory.Step llama = step(steps, "pkg:llama-cpp");
        assertEquals("llama-cpp is installed (0.0.1).", llama.words);
        assertEquals("The search index is ready (2 of 2 cards).", step(steps, "search:index").words);
        assertEquals("Search answers.", step(steps, "search:up").words);
        assertEquals("The cpu build is installed.", step(steps, "bin:" + Ports.named("cpu")).words);
        String bad = sample()
            .replace("\"id\":\"model:embedding\",\"state\":\"ok\"", "\"id\":\"model:embedding\",\"state\":\"missing\"")
            .replace("\"id\":\"bin:" + Ports.named("cpu") + "\",\"state\":\"ok\"", "\"id\":\"bin:" + Ports.named("cpu") + "\",\"state\":\"old\"")
            .replace("\"id\":\"search:index\",\"state\":\"ok\",\"cards\":2,\"of\":2", "\"id\":\"search:index\",\"state\":\"partial\",\"cards\":1,\"of\":2")
            .replace("\"id\":\"search:up\",\"state\":\"ok\"", "\"id\":\"search:up\",\"state\":\"down\"");
        Inventory broken = Inventory.parse(bad);
        assertFalse(broken.ready("4"));
        assertEquals(List.of("model:embedding", "bin:" + Ports.named("cpu")), broken.needs());
        assertEquals("Qwen3-Embedding-0.6B-Q8_0.gguf is not on the phone.", step(broken.steps(), "model:embedding").words);
        assertEquals("The cpu build is out of date.", step(broken.steps(), "bin:" + Ports.named("cpu")).words);
        assertEquals("The search index is half built (1 of 2 cards).", step(broken.steps(), "search:index").words);
        assertEquals("Search does not answer.", step(broken.steps(), "search:up").words);
        String sh = Files.readString(Path.of(SCRIPT));
        for (String[] row : Ports.MODELS) assertFalse("the setup script holds no port of its own", sh.contains(row[0]));
    }

    /** every package setup installs has its plain line beside the script (packages.json), and the lines carry them */
    @Test public void everyPackageHasItsPlainWords() throws Exception {
        String script = Files.readString(Path.of(SCRIPT));
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?m)^PKG_ORDER=\\(([^)]*)\\)").matcher(script);
        assertTrue("PKG_ORDER is in the script", m.find());
        java.util.Map<String, String> plain = Inventory.plain(Files.readString(Path.of("src/main/resources/termux/packages.json")));
        List<String> missing = new ArrayList<>();
        for (String p : m.group(1).trim().split("\\s+")) if (!plain.containsKey(p) || plain.get(p).isBlank()) missing.add(p);
        if (!plain.containsKey("termux-api")) missing.add("termux-api");
        assertEquals("a package with no plain line", List.of(), missing);
        Inventory inv = Inventory.parse(sample());
        assertEquals("Runs the AI models on the phone. llama-cpp is installed (0.0.1).", step(inv.steps(plain), "pkg:llama-cpp").words);
        assertEquals("Lets Termux use phone features (battery, sensors, notifications). Termux:API is installed.", step(inv.steps(plain), "termux:api").words);
        assertEquals(Long.valueOf(0), inv.download);
    }

    /** the index build must print each card count as it happens, and a failed build must not be reported as finished */
    @Test public void indexBuildReportsAsItGoesAndCanFail() throws Exception {
        String script = Files.readString(Path.of(SCRIPT));
        int at = script.indexOf("reading every card once");
        assertTrue(at > 0);
        String step = script.substring(at, script.indexOf("step ", at + 10));
        assertTrue(step.contains("echo \"PROGRESS "));
        assertTrue(step.contains("the search index did not finish"));
        assertFalse(step.contains("|| true"));
        assertFalse(step.contains("| grep "));
    }

    /** the daily learning merge (library/learn-merge) is an inventory item: missing until setup installs it, then ok */
    @Test public void learnMergeIsAnItem() throws Exception {
        Path a = Files.createTempDirectory("setup-learn-new"), b = Files.createTempDirectory("setup-learn-ok");
        try {
            Inventory fresh = Inventory.fromOutput(fresh(a).check()), done = Inventory.fromOutput(finished(b).check());
            assertEquals("missing", fresh.item("engine:learn-merge").state);
            assertEquals("ok", done.item("engine:learn-merge").state);
            assertEquals("The daily learning merge is not installed, so what the apps learn is not added to the training data.",
                step(fresh.steps(), "engine:learn-merge").words);
            assertEquals("The daily learning merge is installed.", step(done.steps(), "engine:learn-merge").words);
        } finally { delete(a); delete(b); }
    }

    /* L: a port's own model (its preset's MODEL) is an item, so Core's start-up check says when it is gone */
    @Test public void aPortsModelIsAnItem() throws Exception {
        Path a = Files.createTempDirectory("setup-portmodel");
        try {
            Phone phone = finished(a);
            Path pd = phone.home.resolve(".meridian/ports/8081"); Files.createDirectories(pd);
            Path model = phone.home.resolve("models/seat2.gguf"); Files.createDirectories(model.getParent());
            Files.writeString(pd.resolve("preset.env"), "ROLE='chat'\nPORT='8081'\nMODEL='" + model + "'\n");
            Inventory gone = Inventory.fromOutput(phone.check());
            assertEquals("missing", gone.item("portmodel:8081").state);
            assertEquals(model.toString(), gone.item("portmodel:8081").file);
            assertTrue(step(gone.steps(), "portmodel:8081").words, step(gone.steps(), "portmodel:8081").words.endsWith("(8081): seat2.gguf is not on the phone."));
            Files.writeString(pd.resolve("preset.shipped"), "MODEL='" + model + "'\n");
            Inventory offered = Inventory.fromOutput(phone.check());
            assertEquals("Core named it, the owner never downloaded it: an offer", "optional", offered.item("portmodel:8081").state);
            assertFalse(offered.downloads());
            assertFalse(offered.needs().contains("portmodel:8081"));
            Files.writeString(model, "GGUF");
            assertEquals("ok", Inventory.fromOutput(phone.check()).item("portmodel:8081").state);
            Files.writeString(pd.resolve("preset.env"), "ROLE='chat'\nPORT='8081'\nMODEL=''\n");
            assertNull("a port with no MODEL is not an item", Inventory.fromOutput(phone.check()).item("portmodel:8081"));
        } finally { delete(a); }
    }

    @Test public void theWantFileIsWhatThisCoreBrings() throws Exception {
        String w = Inventory.want("{\"embedding\":[{\"name\":\"m.gguf\",\"sha\":\"abc\",\"size\":11}]}", "4");
        assertTrue(w.startsWith("bundle 4\n"));
        assertTrue(w.contains("pkg llama-cpp\n"));
        assertTrue(w.contains("pkg git\n"));
        assertTrue(w.contains("pkg unzip\n"));
        assertTrue(w.contains("pkg rsync\n"));
        assertTrue(w.contains("pkg libpopt\n"));
        assertTrue(w.contains("pkg openssl-tool\n"));
        assertTrue(w.contains("pkg npm\n"));
        assertTrue(w.contains("pkg vulkan-loader-android\n"));
        for (String gone : new String[] { "clang", "make", "cmake", "ninja", "vulkan-headers", "shaderc", "opencl-headers", "ocl-icd", "clinfo" })
            assertFalse("build tool stays off the always-installed list: " + gone, w.contains("pkg " + gone + "\n"));
        assertFalse("nothing is compiled on the phone", w.contains("\nsource "));
        String gpuRecipe = "source -DGGML_VULKAN=ON";   /* a port may still ask for a source build */
        assertEquals(Inventory.sha256(gpuRecipe + "\\nsource " + Inventory.LLAMA_REPO + " " + Inventory.LLAMA_REF),
            Inventory.recipeSha(gpuRecipe));
        assertNotEquals("a source pin change invalidates source builds", Inventory.sha256(gpuRecipe), Inventory.recipeSha(gpuRecipe));
        assertTrue(w.contains("model embedding m.gguf abc 11\n"));
        String cpu = String.valueOf(Ports.named("cpu"));
        String text = recipeText(Ports.named("cpu"));
        assertEquals("prebuilt cpu", recipeText(8082));
        assertEquals("prebuilt cpu", recipeText(8084));
        assertEquals("prebuilt cpu", recipeText(8085));
        assertEquals("prebuilt moe", recipeText(8080));
        assertEquals("prebuilt gpu", recipeText(8081));
        assertEquals("prebuilt gpu", recipeText(8083));
        String sha = Inventory.recipeSha(text);
        assertTrue(w.contains("bin " + cpu + " " + sha + "\n"));
        assertTrue(w.contains("cmake " + cpu + " " + sha + " " + text + " "));
        assertTrue(w.matches("(?s).*meridian-engine-cpu-" + Inventory.LLAMA_REF.substring(0, 12) + "-[0-9a-f]{6}-android-arm64\\.tar\\.gz.*"));
        assertFalse("no engine without its checksum and size", w.contains(" - 0\n"));
        assertTrue(w.contains("bin " + Ports.named("main") + " "));
        assertTrue(w.contains("bin " + Ports.model("embedding") + " "));
        assertTrue(w.contains("search 0 " + Ports.model("search") + "\n"));
        assertFalse("the search index is not a llama server", w.contains("bin " + Ports.model("search") + " ") || w.contains("cmake " + Ports.model("search") + " "));
        String sh = Files.readString(Path.of(SCRIPT));
        assertFalse("the setup script must not embed this port's Vulkan/OpenCL recipe flags", sh.contains("-DGGML_VULKAN=ON") || sh.contains("-DGGML_OPENCL=ON"));
        for (String[] row : Ports.MODELS) assertFalse("the setup script holds no port of its own", sh.contains(row[0]));
    }

    @Test public void aChangedPresetMakesOnlyThatPortOld() throws Exception {
        Path tmp = Files.createTempDirectory("setup-recipe");
        try {
            Phone phone = finished(tmp);
            String cpu = String.valueOf(Ports.named("cpu"));
            String gpu = String.valueOf(Ports.named("gpu"));
            String r = Inventory.recipeSha(recipeText(Ports.named("cpu")));
            String g = Inventory.recipeSha(recipeText(Ports.named("gpu")));
            assertNotEquals("the recipe is not the binary", r, BIN_SHA);
            assertNotEquals(r, g);
            JSONObject bins = new JSONObject();
            for (String p : PORTS) {
                String portRecipe = Inventory.recipeSha(recipeText(Integer.parseInt(p)));
                JSONObject entry = new JSONObject().put("recipe", portRecipe).put("file", BIN_SHA);
                if (p.equals(gpu)) {   /* one port with runtime libraries of its own, recorded with it */
                    Path lib = phone.home.resolve(".meridian/ports/" + p + "/lib/libllama.so");
                    Files.createDirectories(lib.getParent()); Files.writeString(lib, "runtime-library-" + p);
                    entry.put("libs", runtimeLibSha(lib.getParent()));
                }
                bins.put(p, entry);
            }
            Files.writeString(phone.home.resolve(".meridian/installed.json"),
                new JSONObject().put("bundle", "4").put("models", new org.json.JSONArray()).put("at", 1).put("bins", bins).toString());
            String w = Files.readString(phone.want);
            for (String p : PORTS) w = w.replace("bin " + p + " " + BIN_SHA + "\n", "bin " + p + " " + Inventory.recipeSha(recipeText(Integer.parseInt(p))) + "\n");
            Files.writeString(phone.want, w);
            Inventory inv = Inventory.fromOutput(phone.check());
            for (String p : PORTS) assertEquals(p, "ok", inv.item("bin:" + p).state);
            w = w.replace("bin " + cpu + " " + r + "\n", "bin " + cpu + " " + g + "\n");
            Files.writeString(phone.want, w);
            String text = phone.check();
            inv = Inventory.fromOutput(text);
            assertEquals("old", inv.item("bin:" + cpu).state);
            for (String p : PORTS) if (!cpu.equals(p)) assertEquals(p, "ok", inv.item("bin:" + p).state);
            w = w.replace("bin " + cpu + " " + g + "\n", "bin " + cpu + " " + r + "\n");
            Files.writeString(phone.want, w);
            Path gpuLib = phone.home.resolve(".meridian/ports/" + gpu + "/lib/libllama.so");
            Files.writeString(gpuLib, "changed runtime library");
            inv = Inventory.fromOutput(phone.check());
            assertEquals("old", inv.item("bin:" + gpu).state);
            for (String p : PORTS) if (!gpu.equals(p)) assertEquals(p, "ok", inv.item("bin:" + p).state);
        } finally { delete(tmp); }
    }

    /** a server put in after the last whole setup: installed.json still speaks of the one before, its own record of the new one */
    @Test public void aServerThatCameAfterTheLastSetupIsJudgedByItsOwnRecord() throws Exception {
        Path tmp = Files.createTempDirectory("setup-later");
        try {
            Phone phone = finished(tmp); String cpu = String.valueOf(Ports.named("cpu")), r = Inventory.recipeSha(recipeText(Ports.named("cpu")));
            JSONObject bins = new JSONObject();
            for (String p : PORTS) bins.put(p, new JSONObject().put("recipe", p.equals(cpu) ? "0".repeat(64) : Inventory.recipeSha(recipeText(Integer.parseInt(p)))).put("file", p.equals(cpu) ? "1".repeat(64) : BIN_SHA));
            Files.writeString(phone.home.resolve(".meridian/installed.json"), new JSONObject().put("bundle", "4").put("models", new org.json.JSONArray()).put("at", 1).put("bins", bins).toString());
            String w = Files.readString(phone.want);
            for (String p : PORTS) w = w.replace("bin " + p + " " + BIN_SHA + "\n", "bin " + p + " " + Inventory.recipeSha(recipeText(Integer.parseInt(p))) + "\n");
            Files.writeString(phone.want, w);
            Path own = phone.home.resolve(".meridian/built/" + cpu); Files.deleteIfExists(own);
            assertEquals("without its own record the old one counts", "old", Inventory.fromOutput(phone.check()).item("bin:" + cpu).state);
            Files.createDirectories(own.getParent()); Files.writeString(own, r + " " + BIN_SHA + " none\n");
            assertEquals("ok", Inventory.fromOutput(phone.check()).item("bin:" + cpu).state);
            Files.writeString(own, r + " " + "2".repeat(64) + " none\n");
            assertEquals("a record of another file does not count", "old", Inventory.fromOutput(phone.check()).item("bin:" + cpu).state);
        } finally { delete(tmp); }
    }

    @Test public void aFreshInstallOpensSetupAndAFinishedSetupOpensEzMode() throws Exception {
        Path page = Path.of("../../front/core/web/core-page.js");
        Path mock = Path.of("../../front/core/web/mock-core.js");
        if (!Files.isRegularFile(page)) {
            page = Path.of("front/core/web/core-page.js");
            mock = Path.of("front/core/web/mock-core.js");
        }
        String js = "const fs=require('fs'),vm=require('vm');"
            + "function load(file,extra){const c=Object.assign({console},extra||{});c.window=c;c.globalThis=c;vm.createContext(c);vm.runInContext(fs.readFileSync(file,'utf8'),c);return c;}"
            + "const page=load(" + org.json.JSONObject.quote(page.toAbsolutePath().toString()) + ",{MeridianClock:{every(){return function(){};}}});"
            + "const fp=page.firstPanel;"
            + "if(fp(null)!=='setup'||fp({ready:false})!=='setup'||fp({})!=='setup') process.exit(2);"
            + "if(fp({ready:true})!=='main') process.exit(3);"
            + "function ready(search){const c=load(" + org.json.JSONObject.quote(mock.toAbsolutePath().toString()) + ",{location:{search}});return JSON.parse(c.MeridianCore.call('setup.state','{}')).ready;}"
            + "if(ready('?mock=1')!==false) process.exit(4);"
            + "if(ready('?mock=1&ready=1')!==true) process.exit(5);";
        ProcessBuilder pb = new ProcessBuilder("node", "-e", js);
        pb.redirectErrorStream(true);
        Process p = pb.start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertEquals(out, 0, p.waitFor());
    }

    /** ?mock=1 renders every section and sub-tab in the shared scheme, with no card inside a card. */
    @Test public void corePageRendersEverySectionInTheScheme() throws Exception {
        Path root = Files.isRegularFile(Path.of("../../front/core/web/core-page.js")) ? Path.of("../..") : Path.of(".");
        /* the script goes to node on the command line, which is encoded in the platform charset (ASCII on a C locale):
           non-ASCII text in it is written as \\u escapes so the test means the same on every machine */
        String js = "const fs=require('fs'),vm=require('vm'),path=require('path');"
            + "const root=" + org.json.JSONObject.quote(root.toAbsolutePath().toString()) + ";"
            + "const pageEl={innerHTML:''};"
            + "const document={readyState:'complete',addEventListener(){},getElementById(id){return id==='page'?pageEl:null;},querySelector(){return null;}};"
            + "const c={console,document,location:{search:'?mock=1'},navigator:{},"
            /* the mock answers later (setTimeout): its answers wait in Q and flush() delivers them, as the phone's would */
            + "setTimeout(f){Q.push(f);return Q.length;},clearTimeout(){},setInterval(){return 1;},clearInterval(){}};"
            + "const Q=[];function flush(){for(let i=0;i<20&&Q.length;i++)Q.splice(0).forEach(function(f){f();});}"
            + "c.window=c;c.globalThis=c;vm.createContext(c);"
            + "function load(rel){vm.runInContext(fs.readFileSync(path.join(root,rel),'utf8'),c,{filename:rel});}"
            + "load('kernel/clock/web/meridian-clock.js');load('front/theme/web/meridian-tw.js');load('front/core/web/mock-core.js');load('front/core/web/core-fold.js');load('front/core/web/core-apps.js');load('front/core/web/core-health.js');load('front/core/web/core-what.js');load('front/core/web/core-page.js');"
            + "flush();function html(){return pageEl.innerHTML;}"
            + "function need(s){if(html().indexOf(s)<0){console.error('missing '+s+'\\n'+html().slice(0,500));process.exit(2);}}"
            + "function ban(s){if(html().indexOf(s)>=0){console.error('banned '+s);process.exit(3);}}"
            + "need('Meridian Core');need('MEM 80%');need('BAT 31\\u00b0');need('Termux');need('Packages');need('Models');need('Ports');need('Search');need('Files from older Meridian versions');need('Run setup');need('Look again');need('tw-opt');need('cpu build');ban('class=\"card\"');ban('<article');"
            + "const views={health:['u-verdict','data-fold=','role=\"switch\"','>Repair<','Trust Ledger again before'],apps:['u-dot ok','The Coder writes a page'],board:['u-tabs','data-board'],care:['Run upkeep','Details','Last run','data-fold='],knowledge:['The Mind','Fix library','Open the pack','For your model'],net:['No internet at all','What the network looks like now','Look again'],about:['4.0.0','Uses']};"
            + "Object.keys(views).forEach(function(id){c.coreView(id);flush();views[id].forEach(need);ban('class=\"card\"');if((html().match(/class=\"tw-page\"/g)||[]).length!==1)process.exit(4);});"
            + "c.coreView('health');flush();"
            + "if(/<button[^>]*>[^<]*Trust Ledger/.test(html())){console.error('fix text is a button');process.exit(5);}";
        ProcessBuilder pb = new ProcessBuilder("node", "-e", js);
        pb.redirectErrorStream(true);
        Process p = pb.start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertEquals(out, 0, p.waitFor());
    }

    @Test public void theBuildFollowsTheRecipeAndRecordsIt() throws Exception {
        Path tmp = Files.createTempDirectory("setup-build");
        try {
            Path home = tmp.resolve("home"), bin = tmp.resolve("bin"), stub = tmp.resolve("build-stub"), log = tmp.resolve("build.log"), want = tmp.resolve("want");
            Files.createDirectories(home); Files.createDirectories(bin);
            Files.writeString(stub, "#!/bin/sh\nport=$1; sha=$2; shift 2; mode=$1\nout=\"${MERIDIAN_BUILD_OUT:?}\"\nmkdir -p \"$out/bin\" \"$out/lib\"\nf=llama-server; [ \"$mode\" = litert ] && f=litert-server\nprintf '%s\\n' \"$*\" > \"$out/bin/$f\"\nchmod +x \"$out/bin/$f\"\nif [ \"$mode\" = source ]; then printf 'lib-%s\\n' \"$port\" > \"$out/lib/libllama.so\"; fi\nprintf '%s %s\\n' \"$port\" \"$*\" >> \"${MERIDIAN_BUILD_LOG:?}\"\n");
            stub.toFile().setExecutable(true);
            Files.writeString(bin.resolve("curl"), "#!/bin/sh\nexit 1\n");
            bin.resolve("curl").toFile().setExecutable(true);
            String w = Inventory.want("{}", "4");
            Files.writeString(want, w);
            String built = run(home, bin, List.of("bash", SCRIPT, "--build", want.toString()), stub, log);
            assertEquals(built, 0, lastCode);
            String cpu = String.valueOf(Ports.named("cpu")), gpu = String.valueOf(Ports.named("gpu"));
            String cpuText = recipeText(Ports.named("cpu")), gpuText = recipeText(Ports.named("gpu"));
            String logged = Files.readString(log);
            assertTrue(logged.contains(cpu + " " + cpuText));
            assertTrue(logged.contains(gpu + " " + gpuText));
            String sh = Files.readString(Path.of(SCRIPT));
            for (String recipe : List.of(cpuText, gpuText)) {
                if (recipe.startsWith("source ")) {
                    for (String flag : recipe.substring("source ".length()).split("\\s+")) {
                        if (flag.startsWith("-DGGML_")) assertFalse("port build flags belong in build.env", sh.contains(flag));
                    }
                }
            }
            JSONObject bins = new JSONObject(Files.readString(home.resolve(".meridian/installed.json"))).getJSONObject("bins");
            for (String p : PORTS) {
                String recipe = Inventory.recipeSha(recipeText(Integer.parseInt(p)));
                assertEquals(p, recipe, bins.getJSONObject(p).getString("recipe"));
                assertEquals(p, sha(home.resolve(".meridian/ports/" + p + "/bin/llama-server")), bins.getJSONObject(p).getString("file"));
                String rt = recipeText(Integer.parseInt(p));
                if (rt.startsWith("source ") || rt.startsWith("prebuilt")) {
                    assertTrue("a built engine records its private runtime libraries: " + p, bins.getJSONObject(p).has("libs"));
                    assertEquals(p, runtimeLibSha(home.resolve(".meridian/ports/" + p + "/lib")), bins.getJSONObject(p).getString("libs"));
                } else {
                    assertFalse("package build does not claim copied source libraries: " + p, bins.getJSONObject(p).has("libs"));
                }
            }
            /* the LiteRT-LM port (BUILD litert): its build is the launcher bin/litert-server, recorded the same way */
            String lit = String.valueOf(Ports.named("litert"));
            assertEquals("litert 0.20.1", recipeText(Integer.parseInt(lit)));
            assertTrue(logged, logged.contains(lit + " litert 0.20.1"));
            assertEquals(Inventory.recipeSha("litert 0.20.1"), bins.getJSONObject(lit).getString("recipe"));
            assertEquals(sha(home.resolve(".meridian/ports/" + lit + "/bin/litert-server")), bins.getJSONObject(lit).getString("file"));
            assertFalse(bins.getJSONObject(lit).has("libs"));
            Inventory inv = Inventory.fromOutput(run(home, bin, List.of("bash", SCRIPT, "--check", want.toString()), null, null));
            assertEquals(0, lastCode);
            for (String p : PORTS) assertEquals(p, "ok", inv.item("bin:" + p).state);
            assertEquals("the LiteRT-LM port's build is found by its launcher", "ok", inv.item("bin:" + lit).state);
            String other = Inventory.sha256(gpuText);
            assertNotEquals(other, Inventory.sha256(cpuText));
            String cpuSha = Inventory.recipeSha(cpuText);
            Files.writeString(want, w.replace("bin " + cpu + " " + cpuSha + "\n", "bin " + cpu + " " + other + "\n"));
            inv = Inventory.fromOutput(run(home, bin, List.of("bash", SCRIPT, "--check", want.toString()), null, null));
            assertEquals(0, lastCode);
            assertEquals("old", inv.item("bin:" + cpu).state);
            for (String p : PORTS) if (!cpu.equals(p)) assertEquals(p, "ok", inv.item("bin:" + p).state);
            Path gpuLib = home.resolve(".meridian/ports/" + gpu + "/lib/libllama.so");
            Files.writeString(gpuLib, "changed runtime library");
            inv = Inventory.fromOutput(run(home, bin, List.of("bash", SCRIPT, "--check", want.toString()), null, null));
            assertEquals("old", inv.item("bin:" + gpu).state);
        } finally { delete(tmp); }
    }

    /** a setup that went on past an engine it could not install does not end as "done" */
    @Test public void aSetupThatLeftServersOutSaysWhichAndWhy() {
        assertEquals("", Inventory.notBuilt("STEP 6/6 Done\nSETUP_DONE\n"));
        assertEquals("", Inventory.notBuilt(null));
        assertEquals("These model servers are not installed: 8080, 8084. The ready-built engine did not download. Everything else is.",
            Inventory.notBuilt("OK packages\nNOTE The ready-built engine did not download.\nNOTE The ready-built engine did not download.\nNOTE these model servers did not build: 8080 8084. The others are ready; Run setup tries again.\nSETUP_DONE\n"));
    }

    /** engines.json's llamaRef is the pin, and ports that share a package share its url, sha256 and size */
    @Test public void everyEngineRefIsThePinAndSharedPackagesMatch() throws Exception {
        JSONObject e = new JSONObject(Files.readString(Path.of("conf/engines.json")));
        for (String p : PORTS) {
            JSONObject o = e.getJSONObject(p);
            String env = Files.readString(Path.of("../../ports/" + p + "/conf/engine.env")), own = env.replaceAll("(?s).*\nREF=([0-9a-f]{40})\n.*", "$1");
            assertEquals(p, own.matches("[0-9a-f]{40}") ? own : Inventory.LLAMA_REF, o.getString("llamaRef"));
            /* until 26 December these were empty: setup found no engine, copied Termux's small launcher and said "done" */
            assertTrue(p + ": the engine's package is made and named by its checksum", o.getString("sha256").matches("[0-9a-f]{64}"));
            assertTrue(p + ": and its size", o.getLong("bytes") > 1_000_000L);
        }
        assertEquals(e.getJSONObject("8081").toString(), e.getJSONObject("8083").toString());
        assertTrue("the reasoning model has the engine for large mixtures", e.getJSONObject("8080").getString("url").contains("meridian-engine-moe-"));
        assertEquals(e.getJSONObject("8082").toString(), e.getJSONObject("8084").toString());
        assertEquals(e.getJSONObject("8082").toString(), e.getJSONObject("8085").toString());
        assertNotEquals(e.getJSONObject("8081").getString("url"), e.getJSONObject("8082").getString("url"));
        assertNotEquals(Inventory.recipeSha(recipeText(8080)), Inventory.recipeSha(recipeText(8082)));
        assertEquals(Inventory.recipeSha(recipeText(8082)), Inventory.recipeSha(recipeText(8084)));
        assertEquals(Inventory.recipeSha(recipeText(8082)), Inventory.recipeSha(recipeText(8085)));
    }

    /** the last step writes what is installed. 4.2.8 wrote it with a name Python did not know: everything was there and Setup said it had stopped */
    @Test public void theLastStepWritesTheRecordAndSaysSoWhenItCannot() throws Exception {
        String script = Files.readString(Path.of(SCRIPT)); Path tmp = Files.createTempDirectory("last");
        try {
            StringBuilder f = new StringBuilder("M=" + tmp + "; MANIFEST=" + tmp + "/manifest.json\n");
            for (String name : new String[] { "merge_built", "write_installed" }) { int at = script.indexOf("\n" + name + "() {"); assertTrue(name, at > 0); f.append(script, at + 1, script.indexOf("\n}\n", at) + 3); }
            Files.writeString(tmp.resolve("manifest.json"), "{\"bundle\":\"5-new\",\"embedding\":[{\"name\":\"e.gguf\",\"sha\":\"ab\"}]}"); Files.writeString(tmp.resolve("installed.json"), "{\"bundle\":\"5-old\",\"bins\":{\"8080\":{\"recipe\":\"r\",\"file\":\"f\"}}}");
            Process p = new ProcessBuilder("bash", "-c", f + "write_installed; echo \"code $?\"").redirectErrorStream(true).start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            assertTrue(out, out.endsWith("code 0\n")); JSONObject o = new JSONObject(Files.readString(tmp.resolve("installed.json")));
            assertEquals("5-new", o.getString("bundle")); assertEquals("r", o.getJSONObject("bins").getJSONObject("8080").getString("recipe")); assertFalse("nothing half written stays", Files.exists(tmp.resolve("installed.json.new")));
        } finally { delete(tmp); }
        assertFalse("no step of Setup ends without saying why", script.contains("write_installed || exit 1"));
        /* every piece of Python in the script names only what it imports */
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("<<'PY'\\n(.*?)\\nPY\\n", java.util.regex.Pattern.DOTALL).matcher(script); int seen = 0;
        while (m.find()) { seen++; String py = m.group(1), got = ""; java.util.regex.Matcher i = java.util.regex.Pattern.compile("(?m)^import (.+)$").matcher(py); while (i.find()) got += "," + i.group(1).replace(" ", "");
            for (String mod : new String[] { "os", "sys", "json", "time", "re", "hashlib", "shutil", "subprocess" }) if (java.util.regex.Pattern.compile("(?<![\\w.])" + mod + "\\.\\w").matcher(py).find()) assertTrue(mod + " is not imported in: " + py, (got + ",").contains("," + mod + ",")); }
        assertTrue(seen >= 3);
    }

    /** the embedding step never asks, and the 4B offer is one preset and one download */
    @Test public void embeddingIsInstalledWithoutAskingAndThe4BOfferIsOneDownload() throws Exception {
        String script = Files.readString(Path.of(SCRIPT));
        int at = script.indexOf("step 3 ");
        assertTrue(at > 0);
        String step = script.substring(at, script.indexOf("step 4", at));
        assertFalse(step.contains("read -p") || step.contains("y/n") || step.toLowerCase().contains("ask"));
        assertTrue(step.contains("fetch "));
        assertEquals(1, script.split("if \\[ \"\\$BIG\" = big \\]", -1).length - 1);
        JSONObject models = new JSONObject(Files.readString(Path.of("src/main/resources/termux/models.json")));
        assertEquals(1, models.getJSONArray("presets").length());
        JSONObject preset = models.getJSONArray("presets").getJSONObject(0);
        assertEquals("qwen3.5-4b-meridian14", preset.getString("id"));
        assertEquals(14, preset.getJSONArray("adapters").length());
        /* the 4B whole from Hugging Face (the same bytes as the pin) and the 14 adapters: the models' release lost its 4B
           parts and 0.6B on 2026-12-21, and those two now come from their originals */
        assertEquals(15, preset.getJSONArray("files").length());
        JSONObject whole = preset.getJSONArray("files").getJSONObject(0);
        assertEquals(preset.getJSONObject("whole").getString("sha"), whole.getString("sha"));
        assertTrue(whole.getString("url").startsWith("https://huggingface.co/"));
        assertTrue(models.getJSONArray("embedding").getJSONObject(0).getString("url").startsWith("https://huggingface.co/Qwen/"));
        String pageFile = Files.isRegularFile(Path.of("../../front/core/web/core-page.js"))
            ? "../../front/core/web/core-page.js" : "front/core/web/core-page.js";
        String page = Files.readString(Path.of(pageFile));
        assertEquals("Install once, then a lasting Download", 2, page.split("data-offer=\"", -1).length - 1);
        assertTrue(page.contains("!p.asked"));
        String java = Files.readString(Path.of("src/android/java/com/meridian/core/setup/MeridianSetup.java"));
        assertTrue(java.contains("preset != null ? \"big\" : \"\""));
        String start = Files.isRegularFile(Path.of("../../engine/start-port/script/start.sh"))
            ? "../../engine/start-port/script/start.sh" : "engine/start-port/script/start.sh";
        assertTrue(Files.readString(Path.of(start)).contains("--reranking --pooling rank"));
    }

    @Test public void aGoodPrebuiltInstallsAndASharedPackageDownloadsOnce() throws Exception {
        Path tmp = Files.createTempDirectory("setup-prebuilt");
        try {
            Pkg pkg = pack(tmp);
            Path home = tmp.resolve("home"), bin = tmp.resolve("bin"), log = tmp.resolve("curl.log");
            Files.createDirectories(home); Files.createDirectories(bin);
            curl(bin, pkg.tar, log);
            String sha = "recipe-shared";
            String line = "cmake %s " + sha + " prebuilt gpu https://example.test/engine.tar.gz " + pkg.sha + " " + pkg.bytes + "\n"
                + "bin %s " + sha + "\n";
            Path want = tmp.resolve("want");
            Files.writeString(want, "bundle 4\n" + String.format(line, "8080", "8080") + String.format(line, "8081", "8081"));
            String out = run(home, bin, List.of("bash", SCRIPT, "--build", want.toString()), null, null, Map.of("MERIDIAN_CPUINFO", cpuinfo(tmp, true).toString()));
            assertEquals(out, 0, lastCode);
            assertEquals(1, Files.readAllLines(log).size());
            assertEquals("prebuilt-server\n", Files.readString(home.resolve(".meridian/ports/8080/bin/llama-server")));
            assertEquals("prebuilt-server\n", Files.readString(home.resolve(".meridian/ports/8081/bin/llama-server")));
            assertEquals("so\n", Files.readString(home.resolve(".meridian/ports/8080/lib/libllama.so")));
            JSONObject bins = new JSONObject(Files.readString(home.resolve(".meridian/installed.json"))).getJSONObject("bins");
            assertEquals(sha, bins.getJSONObject("8080").getString("recipe"));
            assertTrue(bins.getJSONObject("8080").has("libs"));
            assertTrue(bins.getJSONObject("8081").has("libs"));
        } finally { delete(tmp); }
    }

    @Test public void aWrongChecksumIsRefusedAndDeleted() throws Exception {
        Path tmp = Files.createTempDirectory("setup-badsha");
        try {
            Pkg pkg = pack(tmp);
            Path home = tmp.resolve("home"), bin = tmp.resolve("bin"), log = tmp.resolve("curl.log");
            Files.createDirectories(home); Files.createDirectories(bin);
            curl(bin, pkg.tar, log);
            String bad = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
            Path want = tmp.resolve("want");
            Files.writeString(want, "bundle 4\ncmake 8082 r prebuilt cpu https://example.test/engine.tar.gz " + bad + " " + pkg.bytes + "\nbin 8082 r\n");
            String out = run(home, bin, List.of("bash", SCRIPT, "--build", want.toString()), null, null, null);
            assertNotEquals(0, lastCode);
            assertTrue(out, out.contains("The ready-built engine did not match its checksum, so it was not installed."));
            assertFalse(Files.exists(home.resolve(".meridian/cache/engine/" + bad + ".tar.gz")));
            assertFalse(Files.exists(home.resolve(".meridian/ports/8082/bin/llama-server")));
        } finally { delete(tmp); }
    }

    @Test public void anUnpublishedEngineIsRefusedBeforeAnyDownload() throws Exception {
        Path tmp = Files.createTempDirectory("setup-unpub");
        try {
            Path home = tmp.resolve("home"), bin = tmp.resolve("bin"), log = tmp.resolve("curl.log");
            Files.createDirectories(home); Files.createDirectories(bin);
            Files.writeString(bin.resolve("curl"), "#!/bin/sh\necho called >> \"${MERIDIAN_CURL_LOG:?}\"\nexit 1\n");
            bin.resolve("curl").toFile().setExecutable(true);
            Path want = tmp.resolve("want");
            Files.writeString(want, "bundle 4\ncmake 8082 r prebuilt cpu https://example.test/engine.tar.gz - 0\nbin 8082 r\n");
            String out = run(home, bin, List.of("bash", SCRIPT, "--build", want.toString()), null, null, Map.of("MERIDIAN_CURL_LOG", log.toString()));
            assertNotEquals(0, lastCode);
            assertTrue(out, out.contains("The ready-built engine is not published yet."));
            assertEquals(0, Files.exists(log) ? Files.readAllLines(log).size() : 0);
            assertFalse(Files.exists(home.resolve(".meridian/cache/engine")));
        } finally { delete(tmp); }
    }

    @Test public void anUnpublishedEngineFallsBackToTermuxPackageWhenLlamaServerIsPresent() throws Exception {
        Path tmp = Files.createTempDirectory("setup-unpub-fallback");
        try {
            Path home = tmp.resolve("home"), bin = tmp.resolve("bin"), log = tmp.resolve("curl.log");
            Files.createDirectories(home); Files.createDirectories(bin);
            Files.writeString(bin.resolve("curl"), "#!/bin/sh\necho called >> \"${MERIDIAN_CURL_LOG:?}\"\nexit 1\n");
            bin.resolve("curl").toFile().setExecutable(true);
            Files.writeString(bin.resolve("llama-server"), "package-server\n");
            bin.resolve("llama-server").toFile().setExecutable(true);
            Path want = tmp.resolve("want");
            Files.writeString(want, "bundle 4\ncmake 8084 r prebuilt cpu https://example.test/engine.tar.gz - 0\nbin 8084 r\n");
            String out = run(home, bin, List.of("bash", SCRIPT, "--build", want.toString()), null, null, Map.of("MERIDIAN_CURL_LOG", log.toString()));
            assertEquals(out, 0, lastCode);
            assertTrue(out, out.contains("The ready-built engine is not published yet, so setup used Termux's llama-server instead."));
            assertEquals("package-server\n", Files.readString(home.resolve(".meridian/ports/8084/bin/llama-server")));
            assertEquals(0, Files.exists(log) ? Files.readAllLines(log).size() : 0);
            assertFalse(Files.exists(home.resolve(".meridian/cache/engine")));
        } finally { delete(tmp); }
    }

    @Test public void loadWantReadsFromProcessSubstitutionPipe() throws Exception {
        Path tmp = Files.createTempDirectory("setup-pipe-want");
        try {
            Path home = tmp.resolve("home"), bin = tmp.resolve("bin");
            Files.createDirectories(home); Files.createDirectories(bin);
            String cmd = "bash " + SCRIPT + " --check <(cat <<'EOF'\nbundle 4\nmodel embedding Qwen3-Embedding-0.6B-Q8_0.gguf abc 123\nbin 8084 r\nsearch 10 8086\nEOF\n)";
            String out = run(home, bin, List.of("bash", "-c", cmd), null, null, Map.of());
            assertEquals(out, 0, lastCode);
            Inventory inv = Inventory.fromOutput(out);
            assertNotNull(out, inv.item("model:embedding"));
            assertNotNull(out, inv.item("bin:8084"));
            assertEquals(Integer.valueOf(10), inv.item("search:index").of);
        } finally { delete(tmp); }
    }

    /** the job exactly as Core sends it: the owner's search model, a link in ~/models, is found, and the servers are looked at */
    @Test public void theLookAsCoreSendsItReadsItsWant() throws Exception {
        Path tmp = Files.createTempDirectory("setup-look");
        try {
            Path home = tmp.resolve("home"), bin = tmp.resolve("bin"), real = tmp.resolve("real.gguf"), t = tmp.resolve("t");
            Files.createDirectories(home.resolve("models")); Files.createDirectories(bin); Files.createDirectories(t); Files.writeString(real, "a model");
            Files.createSymbolicLink(home.resolve("models/m.gguf"), real);
            StringBuilder sha = new StringBuilder(); for (byte b : java.security.MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(real))) sha.append(String.format("%02x", b));
            Path job = tmp.resolve("job.sh");
            Files.writeString(job, Inventory.checkJob("bundle 4\nmodel embedding m.gguf " + sha + " 7\nbin 8084 r\nsearch 10 8086\n", Files.readString(Path.of(SCRIPT))));
            String out = run(home, bin, List.of("bash", job.toString()), null, null, Map.of("TMPDIR", t.toString()));
            assertEquals(out, 0, lastCode);
            Inventory inv = Inventory.fromOutput(out);
            assertNotNull(out, inv.item("model:embedding")); assertEquals("ok", inv.item("model:embedding").state);
            assertEquals("missing", inv.item("bin:8084").state); assertEquals(Integer.valueOf(10), inv.item("search:index").of);
            try (var left = Files.list(t)) { assertEquals("the list is removed", 0, left.count()); }
        } finally { delete(tmp); }
    }

    @Test public void aWeakCpuUsesTermuxPackageAndACapableCpuUsesThePrebuilt() throws Exception {
        Path tmp = Files.createTempDirectory("setup-cpu");
        try {
            Pkg pkg = pack(tmp);
            Path weakHome = tmp.resolve("weak"), ableHome = tmp.resolve("able"), bin = tmp.resolve("bin"), log = tmp.resolve("curl.log");
            Files.createDirectories(weakHome); Files.createDirectories(ableHome); Files.createDirectories(bin);
            curl(bin, pkg.tar, log);
            Files.writeString(bin.resolve("llama-server"), "package-server\n");
            bin.resolve("llama-server").toFile().setExecutable(true);
            Path want = tmp.resolve("want");
            Files.writeString(want, "bundle 4\ncmake 8082 r prebuilt cpu https://example.test/engine.tar.gz " + pkg.sha + " " + pkg.bytes + "\nbin 8082 r\n");
            String weak = run(weakHome, bin, List.of("bash", SCRIPT, "--build", want.toString()), null, null, Map.of("MERIDIAN_CPUINFO", cpuinfo(tmp, false).toString()));
            assertEquals(weak, 0, lastCode);
            assertTrue(weak, weak.contains("This phone's CPU cannot run the ready-built engine, so setup used Termux's llama-server instead."));
            assertEquals("package-server\n", Files.readString(weakHome.resolve(".meridian/ports/8082/bin/llama-server")));
            assertFalse(Files.exists(weakHome.resolve(".meridian/cache/engine/" + pkg.sha + ".tar.gz")));
            String check = run(weakHome, bin, List.of("bash", SCRIPT, "--check", want.toString()), null, null, Map.of("MERIDIAN_CPUINFO", cpuinfo(tmp, false).toString()));
            Inventory inv = Inventory.fromOutput(check);
            assertEquals("ok", inv.item("engine:cpu").state);
            assertEquals("This phone's CPU cannot run the ready-built engine, so setup used Termux's llama-server instead.",
                step(inv.steps(), "engine:cpu").words);
            if (Files.exists(log)) Files.delete(log);
            String able = run(ableHome, bin, List.of("bash", SCRIPT, "--build", want.toString()), null, null, Map.of("MERIDIAN_CPUINFO", cpuinfo(tmp, true).toString()));
            assertEquals(able, 0, lastCode);
            assertFalse(able.contains("cannot run the ready-built engine"));
            assertEquals("prebuilt-server\n", Files.readString(ableHome.resolve(".meridian/ports/8082/bin/llama-server")));
            assertEquals(1, Files.readAllLines(log).size());
            Path meter = tmp.resolve("meter");
            Files.createDirectories(meter);
            String metered = run(meter, bin, List.of("bash", SCRIPT, "--build", want.toString()), null, null,
                Map.of("MERIDIAN_CPUINFO", cpuinfo(tmp, true).toString(), "MERIDIAN_METERED", "1"));
            assertNotEquals(0, lastCode);
            assertTrue(metered, metered.contains("The ready-built engine waits for Wi-Fi or Download now."));
            assertEquals(1, Files.readAllLines(log).size());
            /* the package lies in the phone's Download folder: nothing is downloaded, and nothing waits */
            Path down = Files.createDirectories(meter.resolve("storage/shared/Download")); Files.writeString(down.resolve("meridian-engine-old.tar.gz"), "another"); Files.copy(pkg.tar, down.resolve("meridian-engine-new.tar.gz"));
            String here = run(meter, bin, List.of("bash", SCRIPT, "--build", want.toString()), null, null, Map.of("MERIDIAN_CPUINFO", cpuinfo(tmp, true).toString(), "MERIDIAN_METERED", "1"));
            assertEquals(here, 0, lastCode); assertEquals("prebuilt-server\n", Files.readString(meter.resolve(".meridian/ports/8082/bin/llama-server"))); assertEquals(1, Files.readAllLines(log).size());
        } finally { delete(tmp); }
    }

    static final class Pkg { final Path tar; final String sha; final long bytes; Pkg(Path tar, String sha, long bytes) { this.tar = tar; this.sha = sha; this.bytes = bytes; } }

    static Pkg pack(Path tmp) throws Exception {
        Path stage = tmp.resolve("stage"), tar = tmp.resolve("engine.tar.gz");
        Files.createDirectories(stage.resolve("bin")); Files.createDirectories(stage.resolve("lib"));
        Files.writeString(stage.resolve("bin/llama-server"), "prebuilt-server\n");
        Files.writeString(stage.resolve("lib/libllama.so"), "so\n");
        Files.writeString(stage.resolve("LICENSE-llama.cpp"), "MIT\n");
        Files.writeString(stage.resolve("engine.json"), "{}\n");
        Process p = new ProcessBuilder("tar", "-czf", tar.toString(), "-C", stage.toString(), "bin", "lib", "LICENSE-llama.cpp", "engine.json").start();
        assertEquals(0, p.waitFor());
        return new Pkg(tar, sha(tar), Files.size(tar));
    }

    static void curl(Path bin, Path tar, Path log) throws Exception {
        String t = tar.toString().replace("'", "'\\''"), l = log.toString().replace("'", "'\\''");
        Files.writeString(bin.resolve("curl"), "#!/bin/sh\nout=\nwhile [ $# -gt 0 ]; do case $1 in -o) out=$2; shift 2;; -C|--retry) shift 2;; *) shift;; esac; done\nprintf '1\\n' >> '" + l + "'\ncp '" + t + "' \"$out\"\n");
        bin.resolve("curl").toFile().setExecutable(true);
    }

    static Path cpuinfo(Path tmp, boolean able) throws Exception {
        Path f = tmp.resolve(able ? "cpu-able" : "cpu-weak");
        String features = able
            ? "fp asimd aes pmull sha1 sha2 crc32 atomics fphp asimdhp i8mm bf16"
            : "fp asimd aes pmull sha1 sha2 crc32 atomics fphp asimdhp";
        Files.writeString(f, "processor\t: 0\nFeatures\t: " + features + "\n");
        return f;
    }

    /** The PATH of a script under test: its stand-ins, then the system's folders. Termux has no /usr/bin and Android's /bin
     *  has no bash or python3, so links to the plain tools the script calls come between. Not the whole PATH of this machine:
     *  on a phone the real pkg, llama-server and termux-battery-status are there, and a test must never reach them. */
    static String path(Path bin) throws Exception {
        Path tools = bin.resolveSibling("tools");
        if (!Files.isDirectory(tools)) {
            Files.createDirectories(tools);
            for (String t : ("bash sh awk basename cat chmod cmake cmp cp cut date dirname du env find git grep gzip head id ln ls mkdir mktemp mv ninja "
                    + "printf python3 rm sed sha256sum sleep sort stat tail tar touch tr uname unzip wc xargs").split(" "))
                for (String d : System.getenv("PATH").split(":"))
                    if (!d.isEmpty() && Files.isExecutable(Path.of(d, t))) { Files.createSymbolicLink(tools.resolve(t), Path.of(d, t).toAbsolutePath()); break; }
        }
        return bin + ":" + tools + ":/usr/bin:/bin";
    }

    static int lastCode;

    static String run(Path home, Path bin, List<String> cmd, Path stub, Path log) throws Exception {
        return run(home, bin, cmd, stub, log, null);
    }

    static String run(Path home, Path bin, List<String> cmd, Path stub, Path log, Map<String, String> extra) throws Exception {
        ProcessBuilder pb = new ProcessBuilder(cmd);
        Map<String, String> env = pb.environment();
        env.put("HOME", home.toString());
        env.put("PATH", path(bin));
        if (stub != null) env.put("MERIDIAN_BUILD", stub.toString());
        if (log != null) env.put("MERIDIAN_BUILD_LOG", log.toString());
        if (extra != null) env.putAll(extra);
        pb.redirectErrorStream(true);
        Process p = pb.start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        lastCode = p.waitFor();
        return out;
    }

    static String recipeText(int port) throws Exception {
        Path root = Files.isDirectory(Path.of("ports")) ? Path.of("ports") : Path.of("../../ports");
        return Files.readString(root.resolve(port + "/conf/build.env")).trim();
    }

    static Inventory.Step step(List<Inventory.Step> steps, String id) {
        for (Inventory.Step s : steps) if (id.equals(s.id)) return s;
        fail(id); return null;
    }

    static final class Phone {
        final Path home, want, bin, dpkg;
        final boolean up, api;
        Phone(Path home, Path want, Path bin, Path dpkg, boolean up, boolean api) {
            this.home = home; this.want = want; this.bin = bin; this.dpkg = dpkg; this.up = up; this.api = api;
        }
        String check() throws Exception {
            List<String> cmd = List.of("bash", SCRIPT, "--check", want.toString());
            ProcessBuilder pb = new ProcessBuilder(cmd);
            Map<String, String> env = pb.environment();
            env.put("HOME", home.toString());
            env.put("PATH", path(bin));
            env.put("MERIDIAN_DPKG", dpkg.toString());
            env.put("MERIDIAN_SEARCH_UP", up ? "1" : "0");
            pb.redirectErrorStream(true);
            Process p = pb.start();
            String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            assertEquals(out, 0, p.waitFor());
            return out;
        }
    }

    static Phone finished(Path tmp) throws Exception { return phone(tmp, true, true, true); }
    static Phone fresh(Path tmp) throws Exception { return phone(tmp, false, false, false); }

    static Phone phone(Path tmp, boolean installed, boolean up, boolean api) throws Exception {
        Path home = tmp.resolve("home"), bin = tmp.resolve("bin"), dpkg = tmp.resolve("dpkg"), want = tmp.resolve("want");
        Files.createDirectories(home); Files.createDirectories(bin); Files.createDirectories(dpkg);
        StringBuilder w = new StringBuilder("bundle 4\n");
        for (String[] pkg : PKGS) {
            if (List.of("npm", "unzip", "rsync", "libpopt", "openssl-tool").contains(pkg[0])) w.append("pkg ").append(pkg[0]).append('\n');
            else w.append("pkg ").append(pkg[0]).append(' ').append(pkg[1]).append('\n');
            if (installed) Files.writeString(dpkg.resolve(pkg[0]), pkg[1]);
        }
        if (installed) Files.writeString(dpkg.resolve("termux-api"), "0.1");
        w.append("model embedding Qwen3-Embedding-0.6B-Q8_0.gguf ").append(MODEL_SHA).append(" 11\n");
        for (String p : PORTS) w.append("bin ").append(p).append(' ').append(BIN_SHA).append('\n');
        w.append("search 2 8086\n");
        Files.writeString(want, w.toString());
        Files.writeString(bin.resolve("dpkg"), "#!/bin/sh\nname=\n[ \"$1\" = -s ] && name=$2\nf=\"${MERIDIAN_DPKG:?}/$name\"\n[ -f \"$f\" ] || exit 1\nprintf 'Package: %s\\nVersion: %s\\n' \"$name\" \"$(cat \"$f\")\"\n");
        Files.writeString(bin.resolve("curl"), "#!/bin/sh\n[ \"${MERIDIAN_SEARCH_UP:-}\" = 1 ] && exit 0\nexit 1\n");
        if (api) Files.writeString(bin.resolve("termux-battery-status"), "#!/bin/sh\nexit 0\n");
        for (String name : List.of("dpkg", "curl", "termux-battery-status")) {
            Path f = bin.resolve(name);
            if (Files.exists(f)) f.toFile().setExecutable(true);
        }
        if (installed) {
            Path m = home.resolve(".meridian");
            Files.createDirectories(m);
            Files.writeString(m.resolve("installed.json"), "{\"bundle\":\"4\",\"models\":[],\"at\":1}");
            Files.writeString(m.resolve("cards-test.vec"), "{\"n\":2,\"pack\":\"t\"}\na\nb\n");
            Files.createDirectories(home.resolve("models"));
            Files.writeString(home.resolve("models/Qwen3-Embedding-0.6B-Q8_0.gguf"), MODEL);
            Path merge = m.resolve("engine/learn-merge/script/merge.py");
            Files.createDirectories(merge.getParent());
            Files.writeString(merge, "print('LEARN-OK')\n");
            for (String p : PORTS) {
                Path server = m.resolve("ports").resolve(p).resolve("bin").resolve("llama-server");
                Files.createDirectories(server.getParent());
                Files.writeString(server, BIN);
                server.toFile().setExecutable(true);
            }
        }
        return new Phone(home, want, bin, dpkg, up, api);
    }

    static String snap(Path home) throws Exception {
        List<String> lines = new ArrayList<>();
        if (Files.exists(home)) try (var w = Files.walk(home)) {
            w.sorted().forEach(p -> {
                try {
                    String rel = home.relativize(p).toString();
                    if (Files.isDirectory(p)) lines.add("d " + rel);
                    else lines.add("f " + rel + " " + Files.size(p) + " " + sha(p));
                } catch (Exception e) { throw new RuntimeException(e); }
            });
        }
        return String.join("\n", lines);
    }

    static String runtimeLibSha(Path dir) throws Exception {
        ProcessBuilder pb = new ProcessBuilder("bash", "-c",
            "find . -maxdepth 1 -type f -name '*.so*' -print0 | sort -z | xargs -0 -r sha256sum | sha256sum | cut -c1-64");
        pb.directory(dir.toFile());
        Process p = pb.start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
        if (p.waitFor() != 0) throw new AssertionError("could not hash runtime libraries in " + dir);
        return out;
    }

    static String sha(Path p) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(p));
        StringBuilder b = new StringBuilder();
        for (byte x : d) b.append(String.format("%02x", x));
        return b.toString();
    }

    static void delete(Path p) throws Exception {
        if (!Files.exists(p)) return;
        try (var w = Files.walk(p)) { w.sorted(Comparator.reverseOrder()).forEach(x -> { try { Files.deleteIfExists(x); } catch (Exception ignored) { } }); }
    }

    /** no answer from Termux is not "installed" */
    @Test public void whatPkgDidNotSayIsMissing() {
        assertEquals(java.util.Arrays.asList("a", "b"), Inventory.missing("a b", ""));
        assertEquals(java.util.Arrays.asList("b"), Inventory.missing("a b", "x\nHAVE a\nMISSING b\n"));
        assertTrue(Inventory.missing("a b", "HAVE a\r\nHAVE b\n").isEmpty());
        assertEquals("clang-tidy is not clang", java.util.Arrays.asList("clang"), Inventory.missing("clang", "HAVE clang-tidy\n"));
    }

    /** what "Use mobile data" is about to cost: ports that share a package fetch it once, LiteRT-LM's wheel beside them */
    @org.junit.Test public void theServersSayWhatTheyDownload() throws Exception {
        java.nio.file.Path f = null;
        for (java.nio.file.Path d = java.nio.file.Paths.get("").toAbsolutePath(); d != null && f == null; d = d.getParent()) { java.nio.file.Path x = d.resolve("update/setup/conf/engines.json"); if (java.nio.file.Files.isRegularFile(x)) f = x; }
        String e = java.nio.file.Files.readString(f); org.json.JSONObject o = new org.json.JSONObject(e);
        long gpu = o.getJSONObject("8081").getLong("bytes"), cpu = o.getJSONObject("8084").getLong("bytes");
        org.junit.Assert.assertEquals(o.getJSONObject("8080").getLong("bytes") + gpu + cpu + Inventory.LITERT_BYTES, Inventory.serverBytes(e, java.util.Arrays.asList("8080", "8081", "8082", "8083", "8084", "8085", "8087")));
        org.junit.Assert.assertEquals(cpu, Inventory.serverBytes(e, java.util.Arrays.asList("8084")));
        org.junit.Assert.assertEquals(0, Inventory.serverBytes(e, new java.util.ArrayList<>()));
    }
}
