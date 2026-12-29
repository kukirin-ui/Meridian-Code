/* meridian-slots.js: window.MeridianSlots, what a job is about, as one name the whole family uses for it: the adapter that is loaded
   for it (engine/adapter-manager), the slot of its episodes in Core's Mind and of its training rows.
     MeridianSlots.code(x)   a language or a file name ("python", "main.cpp") -> "code-py", "code-c" ...; "" when none fits
     MeridianSlots.topic(q)  a question -> its code slot, "android", "llm" or "net"; "" when none fits
     MeridianSlots.shape(q)  the form the answer is asked for in: "table", "json", "list"; "" when none is */
(function (W) {
  "use strict";
  var CODE = { py: "code-py", python: "code-py", sh: "code-sh", bash: "code-sh", shell: "code-sh", zsh: "code-sh",
    js: "code-web", mjs: "code-web", javascript: "code-web", ts: "code-web", typescript: "code-web", html: "code-web", css: "code-web",
    c: "code-c", h: "code-c", cpp: "code-c", cc: "code-c", hpp: "code-c", "c++": "code-c",
    kt: "code-jvm", kts: "code-jvm", kotlin: "code-jvm", java: "code-jvm", rs: "code-rust-go", rust: "code-rust-go", go: "code-rust-go" };
  /* the code adapter for a language name or a file name ("python", "main.cpp"); "" when none fits */
  function codeSlot(x) { var k = String(x || "").toLowerCase(); var e = (k.match(/\.([a-z+]+)$/) || [])[1]; return CODE[e || k] || ""; }
  /* the subject adapter for a question; "" when none fits (then the job's own adapter or the plain base) */
  function topicSlot(text) {
    /* llama.cpp, whisper.cpp, ggml.cpp are projects, not C++ files: their name is not a file name below */
    var t = " " + String(text || "").toLowerCase().replace(/\b(llama|whisper|ggml|stable-diffusion)\.cpp\b/g, "$1cpp") + " ";
    var m = t.match(/```(python|py|bash|sh|shell|javascript|js|typescript|ts|html|css|c\+\+|cpp|c|kotlin|java|rust|go)\b/) || t.match(/\b(python|bash|javascript|typescript|kotlin|java|rust|golang|cpp)\b|\s(c\+\+)(?=[\s,.;:!?)]|$)/) || t.match(/(?<![\w-])[\w-]+\.(py|sh|js|ts|kt|java|rs|go|cpp|c|h)\b/);
    if (m) { var w = m[1] || m[2]; return codeSlot(w === "golang" ? "go" : w); }   /* \b does not stand after c++ (+ is no word character): c++ is matched by its spaces */
    if (/\b(adb|fastboot|magisk|root(ed)?|kernel|apk|android|termux|shizuku|selinux|bootloader|recovery|twrp)\b/.test(t)) return "android";
    if (/\b(gguf|llama\.?cpp|llama-server|quanti[sz]\w*|lora|ollama|tokens?\/s|context (size|window)|q4_k_m|model (file|weights))\b/.test(t)) return "llm";
    if (/\b(http|https|curl|api|dns|vpn|wireguard|tcp|udp|port \d+|ssl|tls|proxy|ip address|router|wi-?fi)\b/.test(t)) return "net";
    return "";
  }
  /* the form an answer is asked for in: "table", "json", "list" or "". In the languages the apps speak; a table of a database,
     a tablet or a tablespoon is none */
  var SHAPE = [
    ["table", /\b(?:in|as|into|with|make|create|give me|show|draw|build|using)\s+(?:me\s+)?(?:an?\s+)?(?:\p{L}+[ -]){0,2}table\b(?!\s+(?:name|row|schema|salt|spoon))|\btable (?:of|comparing|with|that|showing)\b|\b(?:u|kao|napravi|složi|daj|izradi)\s+(?:mi\s+)?tablic\p{L}*|\btablično\b|\b(?:tabelle|tabellarisch)\b|\btableau (?:de|avec|comparatif|qui)|\b(?:en|una?|haz) tabla\b|\btabella\b|\btabel[kac]\p{L}*|表格|таблиц/iu],
    ["json", /\b(?:as|in|valid|only|u|kao|als)\s+json\b|\bjson (?:format|output|object|array)\b/iu],
    ["list", /\b(?:as|in|with|into)\s+(?:an?\s+)?(?:short\s+|numbered\s+|bulleted\s+)?(?:list|bullet points|bullets|checklist|numbered steps)\b|\bbullet points\b|\bstep[- ]by[- ]step\b|\b(?:kao|u obliku) (?:popis\p{L}*|list\p{L}+)|\bpo koracima\b|\bals (?:liste|aufzählung)\b|列表/iu]
  ];
  function shape(text) { var t = String(text || "").slice(0, 2000); for (var i = 0; i < SHAPE.length; i++) if (SHAPE[i][1].test(t)) return SHAPE[i][0]; return ""; }
  W.MeridianSlots = { code: codeSlot, topic: topicSlot, shape: shape };
})(typeof window !== "undefined" ? window : globalThis);
