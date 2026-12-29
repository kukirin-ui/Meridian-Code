package meridian.engine.memory;

import static org.junit.Assert.assertEquals;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * Consumer contract: the MoE master's fit (engine/model-catalog/web/moe.js) is the one Fit's word (fitEstimate, answered by Core's
 * engine.memory with the memory free now) and has no formula and no limit of its own. No estimate: the fit says it is not known.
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
            + "const f=c.MeridianMoE.fit(m,{ramMB:12000,availMB:9000});"
            + "process.stdout.write(JSON.stringify({ok:f.ok,needMB:f.needMB,why:f.why}));";
        Process p = new ProcessBuilder("node", "-e", js).redirectErrorStream(true).start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertEquals(out, 0, p.waitFor());
        return out;
    }

    @Test public void theOneFitsWordAndItsMegabytesAreTaken() throws Exception {
        String out = run("c.fitEstimate=function(m,x,k,free){return {status:free===9000*1048576?'FIT':'NO_FIT',realMb:3072};};");
        assertEquals(out, true, out.contains("\"needMB\":3072") && out.contains("\"ok\":true"));
    }

    @Test public void whatTheOneFitRefusesIsRefused() throws Exception {
        String out = run("c.fitEstimate=function(){return {status:'NO_FIT',realMb:9600};};");
        assertEquals(out, true, out.contains("\"needMB\":9600") && out.contains("\"ok\":false"));
    }

    @Test public void noEstimateMeansTheFitIsNotKnownNotGuessed() throws Exception {
        String out = run("c.fitEstimate=function(){return {need:Infinity,status:''};};");
        assertEquals(out, true, out.contains("\"ok\":false") && out.contains("no memory estimate"));
    }
}
