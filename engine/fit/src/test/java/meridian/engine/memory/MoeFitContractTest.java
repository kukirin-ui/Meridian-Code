package meridian.engine.memory;

import static org.junit.Assert.assertEquals;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * Consumer contract: the MoE master's fit (engine/model-catalog/web/moe.js) takes what must stay in RAM from engine/fit's
 * estimate (fitEstimate, answered by Core's engine.memory from Memory.estimate), and has no second formula of its own.
 * resident = the estimate's "stream" for a mapped MoE model, else its "need"; no estimate: the fit says it is not known.
 */
public class MoeFitContractTest {
    static String run(String fitEstimateJs) throws Exception {
        Path root = Paths.get("").toAbsolutePath();
        while (root != null && !root.resolve("engine/model-catalog/web/moe.js").toFile().isFile()) root = root.getParent();
        String js = "const fs=require('fs'),vm=require('vm');"
            + "const c={X:{}, saveX(){}, meshTuneFor(){return {ctx:8192,ctk:'f16'};}, paramsOf(){return 30;}, console};"
            + fitEstimateJs
            + "c.window=c;vm.createContext(c);"
            + "vm.runInContext(fs.readFileSync(" + "'" + root.resolve("kernel/page/web/meridian-page.js").toString().replace("\\", "/").replace("'", "\\'") + "'" + ",'utf8'),c);"
            + "vm.runInContext(fs.readFileSync(" + "'" + root.resolve("engine/model-catalog/web/moe.js").toString().replace("\\", "/").replace("'", "\\'") + "'" + ",'utf8'),c);"
            + "const m={name:'moe',bytes:18e9,meta:{experts:128,expertsUsed:8,layers:48,nEmb:2048,expFfn:768}};"
            + "const f=c.MeridianMoE.fit(m,{ramMB:12000,availMB:9000,diskGB:100});"
            + "process.stdout.write(JSON.stringify({ok:f.ok,needMB:f.needMB,why:f.why}));";
        Process p = new ProcessBuilder("node", "-e", js).redirectErrorStream(true).start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertEquals(out, 0, p.waitFor());
        return out;
    }

    @Test public void aMappedMoeModelNeedsItsResidentPartOnly() throws Exception {
        String out = run("c.fitEstimate=function(){return {need:20*1073741824,stream:3*1073741824,kv:0,rec:0};};");
        assertEquals(true, out.contains("\"needMB\":3072") && out.contains("\"ok\":true"));
    }

    @Test public void withoutStreamingTheWholeModelMustStayInRam() throws Exception {
        String out = run("c.fitEstimate=function(){return {need:7*1073741824,stream:0,kv:0,rec:0};};");
        assertEquals(out, true, out.contains("\"needMB\":7168") && out.contains("\"ok\":false"));   /* over the 6 GB budget */
    }

    @Test public void noEstimateMeansTheFitIsNotKnownNotGuessed() throws Exception {
        String out = run("c.fitEstimate=function(){return {need:Infinity,stream:0,kv:0,rec:0};};");
        assertEquals(out, true, out.contains("\"ok\":false") && out.contains("no memory estimate"));
    }
}
