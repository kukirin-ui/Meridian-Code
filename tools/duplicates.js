#!/usr/bin/env node
/* The same job done in more than one place in what Chat loads: each capability, the files and functions that do it.
   A capability should have one owner (its station); every other place is to call it. Usage: node tools/duplicates.js > atlas/DUPLICATES-chat.txt */
const fs=require("fs"),acorn=require(require("path").join(__dirname,"node_modules","acorn"));
const ROOT=require("path").dirname(__dirname), www=JSON.parse(fs.readFileSync(ROOT+"/front/chat/web/assets.json")).www;
const page=fs.readFileSync(ROOT+"/front/chat/web/index.html","utf8");
const order=[...page.matchAll(/<script[^>]*src="([^":\/]+\.js)"/g)].map(m=>m[1]);
const SIG={
 "temperature reader (thermal_zone / thermalservice)": /thermal_zone|thermalservice/,
 "free RAM reader (/proc/meminfo MemAvailable)": /MemAvailable/,
 "stops llama-server (kill by --port / pkill)": /pkill -x llama-server|kill \$p|kill -9/,
 "starts llama-server (writes its command line)": /llama-server["' ]*\+|\$BIN|setsid nohup|llama-server -m/,
 "server health (/health, /slots)": /\/health|\/slots/,
 "model memory estimate (KV, weights)": /kvLayers|nKv|fitEstimate|kvMB|KVB/,
 "GGUF header reader": /GGUF|0x46554747|general\.architecture/,
 "picks a model server for a job (routing)": /meshRoute|seat|fallback|line 1|chain/i,
 "llama.cpp flags from settings": /--flash-attn|-fa |--cache-type|-ctk|--n-gpu-layers|-ngl/,
 "Termux job runner (start/status/cancel)": /startJob|jobStatus|cancelJob/,
 "CPU cores / taskset": /taskset|cpufreq|cpu_capacity|-C 0x/,
 "benchmark (llama-bench / timings)": /llama-bench|predicted_per_second|prompt_per_second/,
 "Hugging Face download": /huggingface\.co|hf_hub|resolve\/main/,
 "embedding / vector search": /\/v1\/embeddings|cosine/,
 "reranker": /\/v1\/rerank|rerank/,
};
const hits={}; for(const k in SIG)hits[k]={};
function fnsOf(src,ast){const out=[];const walk=(body,pre)=>{for(const n of body){
  if(n.type==="FunctionDeclaration")out.push([pre+n.id.name,src.slice(n.start,n.end)]);
  else if(n.type==="VariableDeclaration")for(const d of n.declarations){if(d.init&&/Function/.test(d.init.type)&&d.id.name)out.push([pre+d.id.name,src.slice(d.start,d.end)]);}
  if(n.type==="ExpressionStatement"&&n.expression.type==="CallExpression"){const c=n.expression.callee;if((c.type==="FunctionExpression"||c.type==="ArrowFunctionExpression")&&c.body.body)walk(c.body.body,"");}
}};walk(ast.body,"");return out;}
for(const f of order){const src=fs.readFileSync(ROOT+"/"+www[f],"utf8");let ast;try{ast=acorn.parse(src,{ecmaVersion:"latest"});}catch(e){continue;}
 for(const [n,t] of fnsOf(src,ast)) for(const k in SIG) if(SIG[k].test(t)){ (hits[k][f]=hits[k][f]||[]).push(n);} }
for(const k in hits){const files=Object.keys(hits[k]); console.log(`\n${k}: ${files.length} files, ${files.reduce((a,f)=>a+hits[k][f].length,0)} functions`); for(const f of files) console.log(`   ${f}: ${hits[k][f].slice(0,8).join(", ")}${hits[k][f].length>8?" …":""}`);}
