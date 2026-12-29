/* The Fixer without a model on 300 broken programs from outside (outside.json: ten languages, 30 each, written by somebody who does not know
   the rules). Each is really built and run: once broken, once right, then with what the Fixer makes of it, and that once more with a second input
   it has not seen. Half a is what rules may be learned from; half b is only counted.
     node tools/bench/fixer/outside.js [a|b|all] [python,go,..] [result.json]       (needs the compilers; an hour for all) */
"use strict"; const fs=require("fs"),path=require("path"),K=require("../../check/testkit.js"),Box=require("../../../fixer/autofeed/test/_localsandbox.js"),ALL=JSON.parse(fs.readFileSync(path.join(__dirname,"outside.json"),"utf8"));
globalThis.window=globalThis;const store={};globalThis.localStorage={getItem:k=>k in store?store[k]:null,setItem:()=>{}};
const half=process.argv[2]||"b",langs=process.argv[3]||"python,javascript,typescript,bash,ruby,c,cpp,go,rust,java",outF=process.argv[4];
MeridianEngines.answer("run","code",async q=>{const c={run:{build:q.build,cmd:q.cmd,timeoutS:Math.min(q.limit||5,5)},expect:q.expect,files:q.files.map(f=>({path:f.path,broken:f.text}))};
 if(!q.tries){const r=await Box.verify(c,[]);return Object.assign({verdict:r.pass?"pass":"fail",why:r.diff},r);}
 const tried=[];for(let n=0;n<q.tries.length;n++){const r=await Box.verify(c,q.tries[n]);tried.push(Object.assign({n,why:r.diff},r));if(r.pass)break;}return{verdict:"read",tried};});
for(const f of ["meridian-struct.js","meridian-repair.js","meridian-forms.js","meridian-firstaid.js","meridian-prober.js"])require(K.web(f));
const R=globalThis.MeridianRepair,q=s=>"'"+String(s).replace(/'/g,"'\\''")+"'";
const cmd=(run,inp)=>{const p=run.split(" && ");let last=p.pop(),b=p.join(" && ");if(/^go run/.test(last)){b="go build -o app main.go";last="./app";}if(/node main\.ts/.test(last)){last="node --experimental-strip-types --no-warnings main.ts";}
 b=b.replace("-O2","-O0").replace("rustc -O","rustc -C opt-level=0 -C overflow-checks=off");return{build:b,cmd:"printf %s "+q(inp)+" | "+last,timeoutS:5};};
(async()=>{const res=[];for(const l of langs.split(",")){const d=ALL.filter(x=>x.language===l);
 for(let i=0;i<d.length;i++){if(half==="a"&&i%2||half==="b"&&!(i%2))continue;const x=d[i],mk=(src,inp,exp)=>({lang:x.language,files:Object.keys(src).map(p=>({path:p,broken:src[p]})),expect:exp,run:cmd(x.run,inp)});
  const o={id:x.id,kind:x.kind,line:x.line};const b=await Box.verify(mk(x.files_broken,x.input,x.expected_output),[]),f1=await Box.verify(mk(x.files_fixed,x.input,x.expected_output),[]),f2=await Box.verify(mk(x.files_fixed,x.second_input,x.second_expected_output),[]);
  o.valid=!b.pass&&f1.pass&&f2.pass;if(!o.valid){o.why=[b.pass,f1.diff,f2.diff];}
  else{const c=mk(x.files_broken,x.input,x.expected_output);c.id=x.id;const r=await R.repair(c,{});o.ok=r.ok;o.tries=r.tries;o.ms=r.ms;o.pattern=r.pattern;o.desc=r.desc;o.err=r.error;
   if(r.ok){const s={};r.files.forEach(f=>s[f.path]=f.text);const v=await Box.verify(mk(s,x.second_input,x.second_expected_output),[]);o.real=v.pass;}}
  res.push(o);console.log(o.id,o.kind,o.valid?"":"INVALID "+JSON.stringify(o.why).slice(0,200),o.ok?(o.real?"FIXED":"ONLY-FIRST"):"no",o.tries||"",o.desc||"");if(outF)fs.writeFileSync(outF,JSON.stringify(res));}}
 const v=res.filter(x=>x.valid);console.log(v.filter(x=>x.ok&&x.real).length+" of "+v.length+" repaired and right with the second input too; "+v.filter(x=>x.ok&&!x.real).length+" right only with the first; "+(res.length-v.length)+" programs do not fit this machine");
})();
