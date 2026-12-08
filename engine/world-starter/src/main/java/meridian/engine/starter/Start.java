package meridian.engine.starter;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import meridian.engine.flags.Flags;
import meridian.engine.flags.Spec;
import meridian.engine.residency.Sleep;
import meridian.kernel.jscompat.Js;

/**
 * The start script of one model server (the old Chat meshScript, 3.0.39): checks the file and that this llama-server knows
 * its architecture, stops what it has to, starts llama-server detached and waits for /health, then reports READY and what
 * runs (BACKEND, SPEC, MTP, VKINFO, NCTX) and launches the idle watcher. When the server will not start it steps down one
 * thing at a time, each with a NOTE: speculative decoding, the cache and disk options, the one flag the server named
 * (thinking flags and -lm have older forms), the adapters, flash attention, all options, and on Auto the GPU. Output lines:
 * MISSING (exit 3), ARCH_UNKNOWN (exit 4), READY ... (exit 0), FAIL with the log's end (exit 1).
 */
public final class Start {
    private Start() { }

    public static final int MAIN_PORT = 8080;

    /** What one start needs besides the model and its settings. */
    public static final class Ask {
        public int port = MAIN_PORT;
        /** the server's log; null: ~/.meridian/llama-server.log */ public String log;
        /** what to stop first; null: every llama-server but the ports in keep (killMain) */ public String kill;
        /** the extra ports the owner added (they keep running when the main port loads) */ public List<Integer> keep = new ArrayList<>();
        /** the main port's saved-chat line (slot save before the stop), "" for none; used only on the main port without kill */ public String slotSave = "";
        /** adapter files to load (the base's working set), empty for none */ public List<String> adapters = new ArrayList<>();
        /** the models the phone knows (for a draft model) and the models folder */ public Spec.Known known = new Spec.Known();
        /** the port's own environment (Tweaks › Ports), "" for none */ public String portEnv = "";
    }

    /** stops every llama-server but those on the kept ports (the main port is never kept): a stray one holding RAM goes too */
    public static String killMain(List<Integer> keep) {
        List<String> k = new ArrayList<>(); for (int p : keep) if (p != MAIN_PORT) k.add("*\"--port " + p + " \"*");
        return "for p in $(pgrep -x llama-server); do C=$(tr \"\\0\" \" \" < /proc/$p/cmdline); case \"$C\" in " + (k.isEmpty() ? "" : String.join("|", k) + ") ;; ") + "*) kill $p;; esac; done; ";
    }

    /** stops only the llama-server on one port: pgrep -x matches the process name, so the job's own shell is never hit, and
     *  the port is the last argument of every start, hence the space after it. sig: "-9" or null. */
    public static String killPort(int port, String sig) {
        return "for p in $(pgrep -x llama-server); do tr \"\\0\" \" \" < /proc/$p/cmdline | grep -q -- \"--port " + port + " \" && kill " + (sig != null && !sig.isEmpty() ? sig + " " : "") + "$p; done\n";
    }

    public static String script(Map<String, Object> m, Map<String, Object> tu, Ask a) {
        int port = a.port; Object ngl = Flags.ngl(m, tu);
        String kill = a.kill != null && !a.kill.isEmpty() ? a.kill : killMain(a.keep);
        boolean zero = ngl instanceof Double && (Double) ngl == 0;
        Object be = tu.get("backend");
        String bk = zero ? "cpu" : "hybrid".equals(be) ? "cpu+gpu" : "gpu-ffn".equals(be) ? "gpu+cpu(ffn)" : "gpu-attn".equals(be) ? "gpu+cpu(attn)" : "gpu";
        List<String> tf = Flags.thinkFlags(tu);
        StringBuilder s = new StringBuilder();
        s.append("F=").append(Flags.sq(Spec.path(m.get("file"), a.known.dir))).append('\n')
         .append("[ -f \"$F\" ] || { echo \"MISSING $F\"; exit 3; }\n")
         /* the file itself says what it can do: an MTP head (nextn tensors) and MoE experts (*_exps tensors) */
         .append("HD=$(head -c 64000000 \"$F\" 2>/dev/null | grep -a -o -E \"nextn\\.eh_proj|ffn_(gate|up)_exps\" | sort -u | tr \"\\n\" \" \"); case \"$HD\" in *nextn*) MTPN=1;; *) MTPN=0;; esac; case \"$HD\" in *_exps*) MOEN=1;; *) MOEN=0;; esac\n")
         .append(port == MAIN_PORT && (a.kill == null || a.kill.isEmpty()) ? a.slotSave : "")
         .append(Flags.ts(tu))
         /* no image projector: a local turn never carries images */
         .append("MMF=\"\"\n")
         .append("termux-wake-lock 2>/dev/null; ").append(kill).append("sleep 1; mkdir -p ~/.meridian; L=").append(a.log != null && !a.log.isEmpty() ? a.log : "~/.meridian/llama-server.log").append('\n')
         .append(Flags.llamaEnv(tu, port, a.portEnv))
         /* the llama-server that will run must know the file's architecture (general.architecture); one that does not exits at
            once with "unknown model architecture", so say so instead */
         .append("ARCH=$(head -c 1048576 \"$F\" 2>/dev/null | tr -c \"a-z0-9_.\" \"\\n\" | awk 'f&&NF{print;exit} $0==\"general.architecture\"{f=1}'); LB=$(command -v llama-server); AK=1\n")
         .append("if [ -n \"$ARCH\" ] && [ -n \"$LB\" ]; then AK=0; for f in \"$LB\" \"$(dirname \"$LB\")/libllama.so\" \"$(dirname \"$LB\")/../lib/libllama.so\"; do [ -f \"$f\" ] && grep -qaF \"$ARCH\" \"$f\" && AK=1; done; fi\n")
         .append("[ \"$AK\" = 1 ] || { echo \"ARCH_UNKNOWN $ARCH $LB\"; exit 4; }\n");
        if (!a.adapters.isEmpty()) {
            List<String> q = new ArrayList<>(); for (String f : a.adapters) q.add(Flags.sq(f));
            s.append("LORA=\"\"; for A in ").append(String.join(" ", q)).append("; do [ -f \"$A\" ] && LORA=\"${LORA:+$LORA,}$A\" || echo \"LORA_ABSENT $A\"; done; LF=\"\"; [ -n \"$LORA\" ] && LF=\"--lora-init-without-apply --lora $LORA\"\n");
        } else s.append("LF=\"\"\n");
        s.append("NGL=").append(Js.string(ngl)).append("; BK=").append(bk).append("; AUTO=").append("auto".equals(be) ? 1 : 0).append("; ")
         .append("THINK=").append(Flags.sq(tf.get(0))).append("; THINK2=").append(Flags.sq(tf.size() > 1 ? tf.get(1) : "")).append("; THINK3=").append(Flags.sq(tf.size() > 2 ? tf.get(2) : ""))
         .append("; LMOLD=").append(Flags.sq(Flags.loadMode(tu, m)[1])).append("; OPT=\"").append(Flags.opts(tu, m).replace("\"", "")).append("\"\n")
         .append(Spec.opts(m, tu, a.known).sh).append(Flags.memOpts(m, tu))
         .append("start() { setsid nohup $TS llama-server -m \"$F\" $MMF $LF -ngl $NGL -t ").append(Js.string(tu.get("threads"))).append(" -c ").append(Js.string(tu.get("ctx")))
         .append(" --jinja $THINK $OPT $SPEC $MEM --host 127.0.0.1 --port ").append(port).append(" > $L 2>&1 < /dev/null & P=$!; }\n")
         /* every loaded adapter at scale 0 right after the start (some builds ignore --lora-init-without-apply) */
         .append("zl() { N=$(echo \"$LORA\" | tr \",\" \"\\n\" | grep -c .); J=\"\"; k=0; while [ $k -lt $N ]; do J=\"${J:+$J,}{\\\"id\\\":$k,\\\"scale\\\":0}\"; k=$((k+1)); done; curl -s -m 3 -X POST -H \"Content-Type: application/json\" -d \"[$J]\" http://127.0.0.1:").append(port).append("/lora-adapters >/dev/null 2>&1; }\n")
         .append("while :; do\n")
         .append("  start; i=0\n")
         .append("  while [ $i -lt 170 ]; do\n")
         .append("    curl -s -m 2 http://127.0.0.1:").append(port).append("/health 2>/dev/null | grep -q ok && { echo READY; [ -n \"$LF\" ] && zl; [ -n \"$LF\" ] && echo \"LORA_IDS $(curl -s -m 3 http://127.0.0.1:").append(port)
         .append("/lora-adapters 2>/dev/null | tr -d \"\\n\")\"; echo \"BACKEND $BK\"; echo \"SPEC ${SPECT:-off}\"; echo \"MTP $MTPN\"; V=$(grep -m1 -i \"matrix cores\" $L | sed \"s/.*matrix cores/matrix cores/\"); [ -n \"$V\" ] && echo \"VKINFO $V\"; N=$(curl -s -m 3 http://127.0.0.1:").append(port)
         .append("/props 2>/dev/null | grep -o \"n_ctx.:[0-9]*\" | head -1 | grep -o \"[0-9]*$\"); [ -n \"$N\" ] && echo \"NCTX $N\"; ").append(Sleep.launch(port)).append("exit 0; }\n")
         .append("    kill -0 $P 2>/dev/null || break\n")
         .append("    sleep 1; i=$((i+1))\n")
         .append("  done\n")
         .append("  [ $i -ge 170 ] && break\n")
         /* the flag llama-server refused, by name; a group is blamed only when the flag is its own or none is named */
         .append("  BAD=$(grep -m1 -oE \"invalid argument: [^ ]+|handling argument .[^ ]+\" $L | grep -oE -- \"-[-A-Za-z0-9]+\" | tail -1); OWN=0; case \" $THINK $OPT \" in *\" $BAD \"*) [ -n \"$BAD\" ] && OWN=1;; esac; case \"$BAD\" in -lm|--load-mode) OWN=1;; esac\n")
         /* optional groups go first, one at a time: speculative decoding (an older build gets its old draft flags), then the cache and disk options */
         .append("  if [ -n \"$SPEC\" ] && [ \"$OWN\" = 0 ] && grep -qiE \"unknown argument|invalid argument|unrecognized|invalid value|error while handling argument|has been removed|speculative|draft|mtp|ngram\" $L; then\n")
         .append("    if [ -n \"$SPECMIN\" ] && [ \"$SPEC\" != \"$SPECMIN\" ] && [ \"$SPEC\" != \"$SPECOLD\" ]; then SPEC=\"$SPECMIN\"; echo \"NOTE this llama-server refused the draft model settings (-ngld, -td, -Cd, -ctkd, --spec-draft-p-min); started with the draft model on its defaults\"\n")
         .append("    elif [ -n \"$SPECOLD\" ] && [ \"$SPEC\" != \"$SPECOLD\" ]; then SPEC=\"$SPECOLD\"; echo \"NOTE this llama-server is older than the speculative options; used its draft-model flags\"; else SPEC=\"\"; SPECT=off; echo \"NOTE speculative decoding did not start with this llama-server or model; started without it (newer llama.cpp: Tweaks, Build)\"; fi\n")
         .append("    continue\n")
         .append("  fi\n")
         .append("  if [ -n \"$MEM\" ] && [ \"$OWN\" = 0 ] && grep -qiE \"unknown argument|invalid argument|unrecognized|error while handling argument|cache-ram|slot-save|cpu-moe\" $L; then MEM=\"\"; echo \"NOTE this llama-server does not know the cache or disk options; started without them\"; continue; fi\n")
         /* only the flag llama-server named goes (or steps down to its older name), never the whole set; thinking steps down
            -rea off -> --reasoning-budget 0 -> the template switch */
         .append("  if [ -n \"$BAD\" ]; then\n")
         .append("    case \" $THINK \" in *\" $BAD \"*) if [ -n \"$THINK2\" ]; then echo \"NOTE this llama-server does not know $BAD; thinking set with $THINK2\"; THINK=\"$THINK2\"; THINK2=\"$THINK3\"; THINK3=\"\"; else THINK=\"\"; echo \"NOTE this llama-server does not know $BAD; started without a thinking flag (each answer still has a token cap)\"; fi; continue;; esac\n")
         .append("    case \"$BAD\" in -lm|--load-mode) OPT=$(echo \" $OPT \" | sed -E \"s/ -lm [a-z+]+ / $LMOLD /\"); echo \"NOTE this llama-server is older than --load-mode; used $LMOLD\"; continue;; esac\n")
         .append("    case \" $OPT \" in *\" $BAD \"*) OPT=$(echo \" $OPT \" | sed -E \"s/ $BAD( [^- ][^ ]*)? / /; s/^ +| +$//g\"); echo \"NOTE this llama-server does not know $BAD; started without it (the other options stay)\"; continue;; esac\n")
         .append("  fi\n")
         .append("  if [ -n \"$LF\" ]; then LF=\"\"; echo \"NOTE the adapters did not load (another base or a bad file); started without them\"; continue; fi\n")
         .append("  if grep -q \"requires flash_attn\" $L; then\n")
         .append("    case \"$OPT\" in *\"-fa on\"*) OPT=$(echo \"$OPT\" | sed -E \"s/-ct[kv] [a-z0-9_]+//g\"); echo \"NOTE flash attention did not help; started with the f16 KV cache\";; *) OPT=\"$(echo \"$OPT\" | sed -E \"s/-fa [a-z]+//\") -fa on\"; echo \"NOTE the quantized KV cache needs flash attention; turned it on\";; esac\n")
         .append("    continue\n")
         .append("  fi\n")
         .append("  if grep -qiE \"unknown argument|invalid argument|unrecognized|invalid value|error while handling argument|has been removed\" $L; then\n")
         .append("    if [ -n \"$OPT\" ]; then OPT=\"\"; echo \"NOTE this llama-server does not know some options; started without them\"; continue; fi\n")
         .append("  fi\n")
         .append("  if [ \"$AUTO\" = 1 ] && [ \"$NGL\" != 0 ]; then NGL=0; BK=cpu; echo \"NOTE GPU did not start this model; using CPU\"; continue; fi\n")
         .append("  break\n")
         .append("done\n")
         .append("echo FAIL; tail -12 $L; exit 1");
        return s.toString();
    }
}
