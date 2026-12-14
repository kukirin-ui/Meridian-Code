/* meridian start watch (tools/build/assemble_chat.py; written as meridian-start.js, loaded before every other script file) */(function(){var W=window,f=[],up=false,seen={};
function nm(u){u=String(u||"");var b=String(location.href).replace(/[#?].*$/,"").replace(/[^/]*$/,"");return u.indexOf(b)===0?u.slice(b.length):u.replace(/^.*\//,"");}
function add(file,why){file=nm(file);if(!file||seen[file])return;seen[file]=1;f.push(file+": "+why);try{console.error("Meridian: "+file+" "+why);}catch(e){}}
W.addEventListener("error",function(e){var t=e&&e.target;if(t&&t.tagName==="SCRIPT"&&t.src){add(t.src,"not found");return;}
var cs=document.currentScript,file=e&&(e.filename||(cs&&cs.src));if(!up&&file)add(file,"stopped while starting: "+String(e.message||"error").slice(0,80));},true);
W.addEventListener("load",function(){up=true;});
W.MeridianStart={failed:f,started:function(){return up;}};})();
