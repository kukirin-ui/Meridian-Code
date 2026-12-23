package meridian.hardware.profiles;

import meridian.bus.ports.Ports;

/**
 * 3.0.00: Gaming's helper, the part Core runs while a game is in front (Gaming's page is in the background then, and Android
 * slows its timers, so it cannot measure or restore anything). Plain Java, no Android: the JVM test runs it as it is.
 *
 * A posture is what the helper (with the owner's yes) changes for one game, on top of the profile Core already applied:
 *   dnd        "" (untouched), "priority", "alarms" or "none" (total silence)
 *   gameMode   0 untouched, 1 standard, 2 performance, 3 battery   (Android's GameManager, cmd game)
 *   fps        0 untouched, else the FPS cap for that game          (Game Mode intervention, Android 13+, next game start)
 *   downscale  0 untouched, else 0.3..1.0 render resolution         (same)
 *   refresh    0 untouched, else peak screen refresh in Hz          (takes effect at once; a game cannot draw faster than it)
 *   models     "keep", "efficient" (Chat's llama-servers on the efficiency cores), "pause" (the helper and the CPU build stopped,
 *              the main model on the efficiency cores), "full" (main, helper and the CPU build stopped). The GPU build and the old standalone port 8087 are never touched.
 *   effMask    the efficiency cores as a hex mask, measured by Gaming's Silicon Fingerprint
 *   guard      battery temperature in °C: past it, Core caps the screen at 60 Hz until the game closes (0: no guard)
 *   record     the flight recorder: frame times, load and clocks per core, GPU, temperatures, battery power, the CPU time of
 *              the game and of the models, apps that came back after being stopped; one file per session
 *
 * Everything changed is restored exactly when the game leaves: saved values go back (or the setting is deleted when it had
 * none), affinity masks go back to the ones saved, stopped models continue. Without root a process's priority can be raised but
 * never lowered back, so the helper never renices: it could not be restored.
 */
public final class GamePosture {
    public String pkg = "", dnd = "", models = "keep", effMask = "", key = "";
    public int gameMode = 0, fps = 0, refresh = 0;
    public double downscale = 0, guard = 0;
    public boolean record = false;

    public static final String REC_DIR = "/data/local/tmp/meridian-rec";
    public static final String REC_SH = "/data/local/tmp/meridian-rec.sh";
    /* the recorder's pid: "pkill -f meridian-rec.sh" would also match the shell that runs the start command (its command line
       holds that text), so the recorder is stopped by its own pid only */
    public static final String REC_PID = "/data/local/tmp/meridian-rec.pid";

    /** a package name, or "" */
    public static String pkg(String s) { return s != null && s.matches("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+") ? s : ""; }
    static String mask(String s) { return s != null && s.matches("[0-9a-fA-F]{1,16}") ? s.toLowerCase() : ""; }
    static String keyOf(String s) { return s == null ? "" : s.replaceAll("[^A-Za-z0-9=,._:-]", "").substring(0, Math.min(120, s.replaceAll("[^A-Za-z0-9=,._:-]", "").length())); }

    /** the values enter() saves first: peak refresh, min refresh, zen mode (one per line; "null" when unset) */
    public static final String SAVE = "settings get system peak_refresh_rate; settings get system min_refresh_rate; settings get global zen_mode";

    /** set_dnd's word for a mode the owner picked */
    static String dndArg(String m) { return "priority".equals(m) ? "priority" : "alarms".equals(m) ? "alarms" : "none".equals(m) ? "none" : ""; }

    /** zen_mode as Android stores it (0 off, 1 priority, 2 total silence, 3 alarms) back to set_dnd's word */
    public static String zenArg(String zen) {
        String z = zen == null ? "" : zen.trim();
        return "1".equals(z) ? "priority" : "2".equals(z) ? "none" : "3".equals(z) ? "alarms" : "off";
    }

    /** the game mode Core sets: Android keeps an FPS cap or a downscale only for Performance (2) or Battery (3), so a cap with the
     *  mode untouched or Standard uses Performance; 0 when nothing is set */
    public int mode() {
        boolean iv = fps > 0 || downscale > 0;
        if (gameMode == 3) return 3;
        if (iv) return 2;
        return gameMode >= 1 && gameMode <= 2 ? gameMode : 0;
    }

    /** the shell part (Core's elevation helper) */
    public String applyCmd() {
        String p = pkg(pkg);
        StringBuilder s = new StringBuilder();
        String d = dndArg(dnd);
        if (d.length() > 0) s.append("cmd notification set_dnd ").append(d).append("; ");
        int m = mode();
        if (p.length() > 0 && m > 0)
            s.append("cmd game mode ").append(m == 2 ? "performance" : m == 3 ? "battery" : "standard").append(' ').append(p).append("; ");
        if (p.length() > 0 && m >= 2 && (fps > 0 || downscale > 0)) {
            s.append("cmd game set --mode ").append(m);
            if (downscale >= 0.3 && downscale <= 1.0) s.append(" --downscale ").append(trim(downscale));
            if (fps > 0 && fps <= 240) s.append(" --fps ").append(fps);
            s.append(' ').append(p).append("; ");
        }
        if (refresh >= 30 && refresh <= 240) s.append("settings put system peak_refresh_rate ").append(refresh).append(".0; settings put system min_refresh_rate 0.0; ");
        return s.append("true").toString();
    }

    /** puts back what applyCmd changed. saved: SAVE's three lines; gm: a game mode or intervention was set for pkg */
    public static String restoreCmd(String pkg, String[] saved, boolean gm, boolean dndSet) {
        StringBuilder s = new StringBuilder();
        String p = pkg(pkg);
        if (gm && p.length() > 0) s.append("cmd game reset ").append(p).append("; cmd game mode standard ").append(p).append("; ");
        String peak = saved != null && saved.length > 0 ? saved[0].trim() : "null", min = saved != null && saved.length > 1 ? saved[1].trim() : "null";
        s.append(setting("peak_refresh_rate", peak)).append(setting("min_refresh_rate", min));
        if (dndSet && saved != null && saved.length > 2) s.append("cmd notification set_dnd ").append(zenArg(saved[2])).append("; ");
        return s.append("true").toString();
    }
    static String setting(String k, String v) {
        return v.matches("-?[0-9]+(\\.[0-9]+)?") ? "settings put system " + k + " " + v + "; " : "settings delete system " + k + "; ";
    }

    /** Chat's model ports this posture stops (Core holds requests to them until the game closes or the owner resumes). The GPU build is not one of them. */
    public int[] pausePorts() {
        if ("full".equals(models)) return new int[] { Ports.named("main"), Ports.named("helper"), Ports.named("cpu") };
        if ("pause".equals(models)) return new int[] { Ports.named("helper"), Ports.named("cpu") };
        return new int[0];
    }

    /** Termux part, as Termux's own user (llama-server is Termux's process: only Termux may move or stop it). Saves each
     *  server's pid, port and affinity mask, then moves and stops as the posture says. */
    public String termuxEnter() {
        if ("keep".equals(models) || models.length() == 0) return "";
        String m = mask(effMask);
        String stop = "full".equals(models) ? Ports.named("main") + "|" + Ports.named("helper") + "|" + Ports.named("cpu")
            : "pause".equals(models) ? Ports.named("helper") + "|" + Ports.named("cpu") : "";
        /* a posture left over (Core was stopped before the last game closed) is put back first, then this one is saved */
        StringBuilder s = new StringBuilder(termuxLeave());
        s.append("D=$HOME/.meridian; mkdir -p \"$D\"; : > \"$D/posture.prev\"\n");
        /* a model server by its process name (llama-server, or litert-server for a LiteRT-LM port): an exact name, so this
           script, whose own text holds both words, is never taken for one */
        s.append("for p in $(pgrep -f '^([^ ]*/)?((python[0-9.]*|linker64) ([^ ]*/)?)?(llama-server|litert-server)([.]py)?( |$)'); do\n");
        s.append("  c=$(tr '\\0' ' ' < /proc/$p/cmdline 2>/dev/null)\n");
        s.append("  port=$(echo \"$c\" | grep -oE -- '--port [0-9]+' | grep -oE '[0-9]+$'); [ -z \"$port\" ] && port=").append(Ports.named("main")).append("\n");
        s.append("  [ \"$port\" = ").append(Ports.named("gpu")).append(" ] && continue\n");
        s.append("  [ \"$port\" = 8087 ] && continue\n");
        s.append("  was=$(/system/bin/taskset -p $p 2>/dev/null | grep -oE '[0-9a-f]+$')\n");
        if (m.length() > 0) s.append("  [ -n \"$was\" ] || { echo 'could not read model affinity before changing it' >&2; exit 1; }\n");
        else s.append("  [ -n \"$was\" ] || was=unchanged\n");
        s.append("  echo \"$p $port $was\" >> \"$D/posture.prev\"\n");
        if (m.length() > 0) s.append("  /system/bin/taskset -pa ").append(m).append(" $p >/dev/null 2>&1 || exit 1\n");
        if (stop.length() > 0) s.append("  case \"$port\" in ").append(stop).append(") kill -STOP $p || exit 1;; esac\n");
        s.append("done\n");
        return s.toString();
    }

    /** Termux part of leave: every saved server continues and gets its own affinity back (only if it is still that server) */
    public static String termuxLeave() {
        /* Keep the recovery file until every still-live target server has resumed and its saved affinity was restored.
           A vanished PID needs no restoration; a reused PID is ignored unless its executable and port still match. */
        return "D=$HOME/.meridian\nif [ -f \"$D/posture.prev\" ]; then\n"
            + "failed=0\n"
            + "while read p port was || [ -n \"$p$port$was\" ]; do\n"
            + "  case \"$p\" in ''|*[!0-9]*) failed=1; continue;; esac\n"
            + "  case \"$port\" in ''|*[!0-9]*) failed=1; continue;; esac\n"
            + "  case \"$was\" in unchanged) ;; ''|*[!0-9a-fA-F]*) failed=1; continue;; esac\n"
            + "  [ -d \"/proc/$p\" ] || continue\n"
            + "  [ -r \"/proc/$p/cmdline\" ] || { failed=1; continue; }\n"
            + "  c=$(tr '\\0' ' ' < \"/proc/$p/cmdline\" 2>/dev/null)\n"
            + "  a0=${c%% *}; case \"${a0##*/}\" in llama-server|litert-server) ;; *) continue;; esac\n"
            + "  liveport=$(echo \"$c\" | grep -oE -- '--port [0-9]+' | grep -oE '[0-9]+$'); [ -z \"$liveport\" ] && liveport=" + Ports.named("main") + "\n"
            + "  [ \"$liveport\" = \"$port\" ] || continue\n"
            + "  if ! kill -CONT \"$p\" 2>/dev/null; then [ -r \"/proc/$p/cmdline\" ] && failed=1; fi\n"
            + "  if [ \"$was\" = unchanged ]; then :; elif [ -n \"$was\" ]; then\n"
            + "    if ! /system/bin/taskset -pa \"$was\" \"$p\" >/dev/null 2>&1; then [ -r \"/proc/$p/cmdline\" ] && failed=1; fi\n"
            + "  else failed=1; fi\n"
            + "done < \"$D/posture.prev\"\n"
            + "if [ \"$failed\" -eq 0 ]; then rm -f \"$D/posture.prev\"; else echo 'model posture restore incomplete; recovery file retained' >&2; exit 1; fi\n"
            + "fi\n";
    }

    /** the flight recorder: one line per second (frame times from SurfaceFlinger, /proc/stat, clocks, GPU, battery), temperatures
     *  and thermal status every 5 s, the CPU time of the game and of each llama-server, and apps from the stop list that started
     *  again (every 15 s). It ends by itself when the game has been gone for 2 minutes; Core also stops it on leave. */
    public static String recorderScript() {
        return "P=\"$1\"; F=\"$2\"; K=\"$3\"; K2=\"$4\"; echo $$ > " + REC_PID + "\n"
            + "L=$(dumpsys SurfaceFlinger --list 2>/dev/null | grep -F \"$P\" | grep -m1 SurfaceView)\n"
            + "[ -n \"$L\" ] || L=$(dumpsys SurfaceFlinger --list 2>/dev/null | grep -m1 -F \"$P\")\n"
            + "echo \"H $(date +%s) $P $K2 $(getprop ro.product.model | tr ' ' _)\" >> \"$F\"\n"
            + "echo \"LAYER $L\" >> \"$F\"\n"
            + "LAST=0; i=0; gone=0\n"
            + "g=/sys/kernel/gpu; [ -d $g ] || g=/sys/class/kgsl/kgsl-3d0\n"
            + "while :; do\n"
            + "  i=$((i+1)); now=$(date +%s)\n"
            + "  gp=$(pidof \"$P\" | cut -d' ' -f1)\n"
            + "  if [ -z \"$gp\" ]; then gone=$((gone+1)); [ $gone -ge 120 ] && exit 0; sleep 1; continue; fi; gone=0\n"
            + "  if [ -n \"$L\" ]; then\n"
            + "    o=$(dumpsys SurfaceFlinger --latency \"$L\" 2>/dev/null | awk -v last=$LAST 'NR==1{p=$1;next} NF>=3 && $2>last && $2>0 && $2<9e18 {t[n++]=$2} END{s=\"\"; q=last; for(i=0;i<n;i++){ if(q>0) s=s\" \"int((t[i]-q)/1e4)/100; q=t[i]} printf \"%.0f %s%s\", (n?t[n-1]:last), p, s}')\n"
            + "    LAST=${o%% *}; echo \"S $now ${o#* }\" >> \"$F\"\n"
            + "  fi\n"
            + "  { echo \"T $now\"; grep '^cpu[0-9]' /proc/stat\n"
            + "    for c in /sys/devices/system/cpu/cpu[0-9]*; do echo \"F ${c##*cpu} $(cat $c/cpufreq/scaling_cur_freq 2>/dev/null || echo 0)\"; done\n"
            + "    for f in gpu_busy gpu_utilization utilization gpu_load load gpu_busy_percentage gpubusy; do [ -r $g/$f ] && { echo \"GB $(head -n1 $g/$f)\"; break; }; done\n"
            + "    b=/sys/class/power_supply/battery; echo \"BAT $(cat $b/current_now 2>/dev/null) $(cat $b/voltage_now 2>/dev/null) $(cat $b/temp 2>/dev/null) $(cat $b/status 2>/dev/null)\"\n"
            + "    echo \"PG $(cut -d' ' -f14,15 /proc/$gp/stat 2>/dev/null)\"\n"
            + "    for m in $(pgrep -f '^([^ ]*/)?((python[0-9.]*|linker64) ([^ ]*/)?)?(llama-server|litert-server)([.]py)?( |$)'); do echo \"PM $m $(cut -d' ' -f14,15 /proc/$m/stat 2>/dev/null)\"; done\n"
            + "    if [ $((i % 5)) = 1 ]; then\n"
            + "      for z in /sys/class/thermal/thermal_zone*; do t=$(cat $z/type 2>/dev/null); case \"$t\" in *cpu*|*CPU*|*gpu*|*GPU*|*g3d*|*skin*|*therm*|*bat*|*BAT*|*soc*|*ap_*|*big*|*mid*|*little*|*quiet*|*shell*) echo \"Z $t $(cat $z/temp 2>/dev/null)\";; esac; done\n"
            + "      echo \"TS $(dumpsys thermalservice 2>/dev/null | grep -m1 -i 'Thermal Status' | grep -oE '[0-9]+' | head -1)\"\n"
            + "    fi\n"
            + "    if [ $((i % 15)) = 1 ] && [ -n \"$K\" ]; then for k in $K; do pidof \"$k\" >/dev/null && echo \"R $k\"; done; fi\n"
            + "  } >> \"$F\"\n"
            + "  sleep 1\n"
            + "done\n";
    }

    /** starts the recorder as Core's shell user, in the background, for this game */
    public String recorderStart(long nowSec, String[] stopped) {
        String p = pkg(pkg);
        if (!record || p.length() == 0) return "";
        StringBuilder k = new StringBuilder();
        for (String x : stopped == null ? new String[0] : stopped) if (pkg(x).length() > 0) k.append(k.length() > 0 ? " " : "").append(x);
        String file = REC_DIR + "/" + p + "." + nowSec + ".rec";
        return "mkdir -p " + REC_DIR + "; cat > " + REC_SH + " <<'MERIDIAN_EOS'\n" + recorderScript() + "MERIDIAN_EOS\n"
            + RECORDER_STOP + "; (nohup sh " + REC_SH + " " + p + " " + file + " '" + k + "' '" + keyOf(key) + "' >/dev/null 2>&1 &); echo " + file;
    }

    public static final String RECORDER_STOP = "[ -f " + REC_PID + " ] && kill $(cat " + REC_PID + ") 2>/dev/null; rm -f " + REC_PID + "; true";

    /** the guard: the screen capped at 60 Hz until the game closes (leave() puts the saved refresh back), a line in the
     *  session's file, and a notification that says why */
    public static String guardCmd(String file, double tempC) {
        String t = String.format(java.util.Locale.ROOT, "%.1f", tempC);
        return "settings put system peak_refresh_rate 60.0; settings put system min_refresh_rate 0.0; "
            + (file != null && file.startsWith(REC_DIR + "/") && file.matches("[A-Za-z0-9_./-]+") ? "echo \"G $(date +%s) " + t + "\" >> " + file + "; " : "")
            + "cmd notification post -S bigtext -t 'Meridian Gaming' meridian-guard 'Battery " + t + " °C. The screen is capped at 60 Hz until the game closes, to keep the heat down.' >/dev/null 2>&1; true";
    }

    static String trim(double d) { String s = String.format(java.util.Locale.ROOT, "%.2f", d); return s.replaceAll("0+$", "").replaceAll("\\.$", ""); }
}
