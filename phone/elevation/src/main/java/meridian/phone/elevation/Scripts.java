package meridian.phone.elevation;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Core's script catalog: the fixed shell text behind the family apps' tuning, telemetry, Isolate and display controls.
 * The text was moved here word for word from the pages that used to build it (front/gaming, front/parallel), so a page
 * now only names an entry and gives its arguments. The caller-aware entry point enforces each script family's owner.
 * <p>
 * Every entry lists its arguments, each with a whole-value pattern; a pattern never admits a quote or a newline, and a
 * value with either is refused before any pattern is tried. The command is
 * {@code set -- 'arg1' 'arg2' ...}, then {@link #PRELUDE}, then the entry's text: arguments reach the script only as its
 * positional parameters ($1, $2, "$@") and are never pasted into the text, so no argument can change what runs.
 * <p>
 * Sources: https://pubs.opengroup.org/onlinepubs/9699919799/utilities/V3_chap02.html#tag_18_02_02 (inside single quotes
 * no character is special); https://pubs.opengroup.org/onlinepubs/9699919799/utilities/V3_chap02.html#set (set --
 * assigns the positional parameters); https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges
 * (expose narrow, validated operations to a page, not a command runner).
 */
final class Scripts {
    private Scripts() { }

    /** One argument: its name (used in the refusal) and the pattern the whole value must match. */
    static final class Arg {
        final String name;
        final Pattern ok;
        Arg(String name, Pattern ok) { this.name = name; this.ok = ok; }
    }

    /** One entry: fixed arguments, then optionally 1 to restMax more of the rest kind, and the text. */
    static final class Script {
        final String name;
        final Arg[] fixed;
        final Arg rest;
        final int restMax;
        final String body;
        Script(String name, Arg[] fixed, Arg rest, int restMax, String body) {
            this.name = name; this.fixed = fixed; this.rest = rest; this.restMax = restMax; this.body = body;
        }
    }

    /** An Android package name. */
    static final Pattern PKG = Ops.PACKAGE;
    /** A file under /sys/ with no . or .. part (the helper's own reads then decide what may be opened). */
    static final Pattern SYS = Pattern.compile("(?!.*/\\.\\.?(/|$))/sys/[A-Za-z0-9_.,:@+/-]{1,200}");
    /** Self-Test: a screen coordinate. */
    static final Pattern QA_N = Pattern.compile("0|[1-9][0-9]{0,4}");
    /** Self-Test: text to type, printable ASCII without a quote, backslash, backtick or dollar sign, 1 to 200 characters. */
    static final Pattern QA_TEXT = Pattern.compile("[A-Za-z0-9 _+\\-*/=().,:;<>!?#%@&\\[\\]{}^~|]{1,200}");
    /** A GPU node: a name inside the GPU folder, or a file under /sys/. */
    static final Pattern NODE = Pattern.compile("(?!\\.\\.?$)[A-Za-z0-9_.-]{1,64}|" + SYS.pattern());

    private static final Map<String, Script> ALL = new LinkedHashMap<>();

    /** FRONT: the package whose window has the focus; "(name)" for a window that is no app's (the shade, the lock screen) */
    static final String FAR_FRONT = "far_front() {\n"
        + "  w=$(dumpsys window 2>/dev/null | grep -oE 'mCurrentFocus=Window\\{[^}]*\\}' | tail -n 1); w=${w##* }; w=${w%\\}}\n"
        + "  case \"$w\" in */*) FRONT=${w%%/*};; PopupWindow*) FRONT=$(dumpsys activity activities 2>/dev/null | grep -m1 -oE '(topResumedActivity|mResumedActivity|ResumedActivity)[^/]* [A-Za-z][A-Za-z0-9_.]*/' | grep -oE '[A-Za-z][A-Za-z0-9_.]*/$'); FRONT=${FRONT%/};; '') FRONT='(nothing)';; *) FRONT=\"($w)\";; esac\n"
        + "}\n";
    static final String FAR = FAR_FRONT + "far_front; case \"$1:$FRONT\" in \"$FRONT:$FRONT\"|family:com.meridian.core|family:com.meridian.chat|family:com.meridian.shell.gaming|family:com.meridian.parallel|family:com.meridian.nullcloud) :;; *) echo \"FRONT $FRONT\"; exit 3;; esac\n";
    /** the numbers of Meridian's own questions among the notifications (OwnerQuestion: peer/online 7460, 7461 and 7462, front/shell 7440) */
    static final Pattern FILM = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_-]{0,60}");
    /** A picture for an agent shows no notification of another app. The shade pulled down takes the focus and is refused above;
        a heads-up notification lies over the app without taking it, so the windows are read: the shade's window is on screen
        while the shade or a heads-up shows. 1: none of it is on screen. 0: it is. 2: the windows could not be read, or no shade window is among them (Android always has one, so it was not recognised). */
    static final String FAR_COVER = "far_covered() {\n"
        + "  wins=$(dumpsys window windows 2>/dev/null)\n"
        + "  printf '%s\\n' \"$wins\" | grep -q 'Window #[0-9]' || return 2\n"
        + "  printf '%s\\n' \"$wins\" | awk '\n"
        + "    /Window #[0-9]+ Window\\{/ { shade = (tolower($0) ~ /notificationshade|heads.?up/); if (shade) { found = 1; saw = 0; vis = 0; zero = 0 }; next }\n"
        + "    /ty=NOTIFICATION_SHADE/ { if (!shade) { shade = 1; found = 1; saw = 0; vis = 0; zero = 0 } }\n"
        + "    shade && /isVisible=/ { saw = 1 }\n"
        + "    shade && /isVisible=true/ { vis = 1 }\n"
        + "    shade && /mViewVisibility=0x0([^0-9a-f]|$)/ { zero = 1 }\n"
        + "    END { if (vis) exit 0; if (!found) exit 2; if (!saw && zero) exit 0; if (!saw) exit 2; exit 1 }\n"
        + "  '\n"
        + "}\n";
    static final String FAR_CLEAR = "far_covered; [ $? -eq 1 ] || { echo COVERED; exit 6; }\n";
    static final String FAR_FREE = "cmd notification list 2>/dev/null | grep -qE '\\|com\\.meridian[a-z.]*\\|(7440|7460|7461|7462)\\|' && { echo ASKING; exit 4; }\n";
    static final String PRELUDE = "HOME=/data/local/tmp; mkdir -p \"$HOME/.meridian\" 2>/dev/null; chmod 700 \"$HOME/.meridian\" 2>/dev/null; [ -w \"$HOME/.meridian\" ] || { echo \"No folder of its own to work in.\"; exit 1; }\n";
    static final String PW_MON = "PV=$(cat /sys/class/power_supply/battery/voltage_now 2>/dev/null); PI=$(cat /sys/class/power_supply/battery/current_now 2>/dev/null)\n"
            + "if [ -z \"$PI\" ]; then for f in /sys/class/power_supply/*/current_now; do x=$(cat $f 2>/dev/null); if [ -n \"$x\" ] && [ \"$x\" != 0 ]; then PI=$x; d=${f%/*}; PV=$(cat $d/voltage_now 2>/dev/null); break; fi; done; fi\n"
            + "if [ -z \"$PI\" ]; then PI=$(dumpsys battery 2>/dev/null | awk -F\": *\" 'tolower($1) ~ /current now/ {print $2; exit}'); fi\n"
            + "if [ -z \"$PV\" ]; then PV=$(dumpsys battery 2>/dev/null | awk '/^ *voltage:/ {print $2; exit}'); fi\n"
            + "echo \"PV=$PV\"; echo \"PI=$PI\"; echo \"PT=$(cat /sys/class/power_supply/battery/temp 2>/dev/null)\"\n"
            + "n=0; for c in /sys/class/thermal/cooling_device*; do s=$(cat $c/cur_state 2>/dev/null); [ \"${s:-0}\" -gt 0 ] 2>/dev/null && n=$((n+1)); done; echo \"THR=$n\"\n";
    static final String PROF_FN = "MD=/data/local/tmp/.meridian; mkdir -p $MD 2>/dev/null\n"
            + "p_perf(){ cmd thermalservice override-status 0; cmd power set-fixed-performance-mode-enabled false; cmd power set-adaptive-power-saver-enabled false 2>/dev/null; settings put global low_power 0; settings put global sem_enhanced_cpu_responsiveness 1; settings put global restricted_device_performance 0,0; settings put global sem_power_mode_limited_cpu_enabled 0; settings put secure game_auto_temperature_control 0; echo false > $MD/fixperf; }\n"
            + "p_free(){ p_perf; settings put global sem_enhanced_cpu_responsiveness 0; am force-stop com.samsung.android.game.gos; cmd package suspend com.samsung.android.game.gos >/dev/null 2>&1; }\n"
            + "p_gentle(){ cmd power set-fixed-performance-mode-enabled false; settings put global sem_enhanced_cpu_responsiveness 0; settings put global sem_power_mode_limited_cpu_enabled 1; settings put global restricted_device_performance 1,1; settings put global low_power 1; cmd thermalservice override-status 1; echo false > $MD/fixperf; }\n"
            + "p_cool(){ cmd power set-fixed-performance-mode-enabled false; settings put global sem_enhanced_cpu_responsiveness 0; settings put global sem_power_mode_limited_cpu_enabled 1; settings put global restricted_device_performance 1,1; settings put global low_power 1; cmd thermalservice override-status 3; echo false > $MD/fixperf; }\n"
            + "p_normal(){ cmd thermalservice reset; cmd power set-fixed-performance-mode-enabled false; settings put global sem_enhanced_cpu_responsiveness 0; settings put global sem_power_mode_limited_cpu_enabled 0; settings put global restricted_device_performance 0,0; settings put global low_power 0; settings put secure game_auto_temperature_control 1; cmd package unsuspend com.samsung.android.game.gos >/dev/null 2>&1; echo false > $MD/fixperf; }\n"
            + "p_model(){ cmd thermalservice override-status 0; cmd power set-fixed-performance-mode-enabled true; cmd power set-adaptive-power-saver-enabled false 2>/dev/null; settings put global low_power 0; settings put global restricted_device_performance 0,0; settings put global sem_power_mode_limited_cpu_enabled 0; settings put secure game_auto_temperature_control 0; settings put global sem_enhanced_cpu_responsiveness 0; am force-stop com.samsung.android.game.gos; cmd package suspend com.samsung.android.game.gos; echo true > $MD/fixperf; }\n"
            + "p_fixed(){ cmd power set-fixed-performance-mode-enabled true; echo true > $MD/fixperf; }\n"
            + "snap(){ for p in /sys/devices/system/cpu/cpufreq/policy*; do v=$(cat $p/scaling_max_freq 2>/dev/null); printf \"%s %s MHz, \" \"${p##*/}\" \"$(( ${v:-0} / 1000 ))\"; done; g=$(cat /sys/kernel/gpu/gpu_max_clock 2>/dev/null); printf \"GPU %s MHz\" \"$(( ${g:-0} / 1000 ))\"; }\n";
    static final String HG_STOP = "G=$MD/heatguard; mkdir -p $G\n"
            + "if [ -f $G/pid ]; then grep -qa guard.sh /proc/$(cat $G/pid)/cmdline 2>/dev/null && kill $(cat $G/pid) 2>/dev/null; rm -f $G/pid; fi\n";   /* after a restart the number may be another program's */
    /* Android keeps the thermal override and the fixed performance mode in the memory of its system process, so a restart of the phone, or
       of Android alone after a crash, forgets them; the heat guard is a program and ends too. ALIVE says which life of the system the
       owner's choice was applied in */
    static final String ALIVE = "MD=/data/local/tmp/.meridian; mkdir -p $MD 2>/dev/null; alive(){ echo \"$(cat /proc/sys/kernel/random/boot_id 2>/dev/null) $(pidof system_server)\"; }\n";
    static final String SETTING = "case \"$1\" in enhcpu) NS=global; K=sem_enhanced_cpu_responsiveness; DEF=0;; gametemp) NS=secure; K=game_auto_temperature_control; DEF=1;; esac\n";
    static final String BENCH_READ = "if [ -f /data/local/tmp/.meridian/refresh-orig ]; then echo \"NOW=on\"; else echo \"NOW=off\"; fi; echo \"peak $(settings get system peak_refresh_rate) Hz, min $(settings get system min_refresh_rate) Hz\"\n";
    static final String BENCH_OFF = "mkdir -p /data/local/tmp/.meridian\n"
            + "f=/data/local/tmp/.meridian/refresh-orig; if [ -f $f ]; then read p m < $f; if [ \"$p\" = null ] || [ -z \"$p\" ]; then settings delete system peak_refresh_rate; else settings put system peak_refresh_rate $p; fi; if [ \"$m\" = null ] || [ -z \"$m\" ]; then settings delete system min_refresh_rate; else settings put system min_refresh_rate $m; fi; rm -f $f; fi; svc power stayon false\n";
    static final String BENCH_ON = "mkdir -p /data/local/tmp/.meridian\n"
            + "f=/data/local/tmp/.meridian/refresh-orig; [ -f $f ] || echo \"$(settings get system peak_refresh_rate) $(settings get system min_refresh_rate)\" > $f\n"
            + "settings put system peak_refresh_rate 60.0; settings put system min_refresh_rate 60.0; svc power stayon usb\n";
    /* One never-touch list for every operation that stops or restricts other apps (Isolate, the task killer's apps.stop,
       Workstation mode): Termux, Meridian, the system's own parts, the keyboard and launcher, the phone, SMS and dialer
       apps, accessibility services, clocks and alarms, and the app that runs an active VPN. KEEPX: more packages the
       caller keeps. Sets KEEP (" a b c ", for case matching). */
    static final String NEVER = "KEEP=\" com.meridian.core com.meridian.chat com.meridian.parallel com.meridian.nullcloud com.meridian.shell.gaming com.termux com.termux.api com.termux.x11 com.termux.boot"
        + " com.android.systemui com.android.phone com.android.server.telecom com.android.webview com.google.android.webview com.google.android.trichromelibrary com.samsung.android.honeyboard"
        + " com.sec.android.app.launcher com.android.providers.media com.samsung.android.game.gos com.samsung.android.game.gametools com.android.bluetooth com.android.nfc"
        + " com.samsung.android.networkstack com.android.networkstack com.sec.android.app.clockpackage com.google.android.deskclock com.android.deskclock $KEEPX \"\n"
        + "IME=$(settings get secure enabled_input_methods 2>/dev/null | tr ':;' '\\n\\n' | cut -d/ -f1 | tr '\\n' ' '); HP=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME 2>/dev/null | tail -n1 | cut -d/ -f1)\n"
        + "ROLES=$(for r in SMS DIALER; do cmd role get-role-holders android.app.role.$r 2>/dev/null; done | tr '\\n;' '  ')\n"
        + "ACC=$(settings get secure enabled_accessibility_services 2>/dev/null | tr ':' '\\n' | cut -d/ -f1 | tr '\\n' ' ')\n"
        + "VPN=$(settings get secure always_on_vpn_app 2>/dev/null | grep -v null); for u in $(dumpsys connectivity 2>/dev/null | grep -A3 'TRANSPORT_VPN' | grep -oE 'OwnerUid: [0-9]+' | grep -oE '[0-9]+' | sort -u); do VPN=\"$VPN $(pm list packages -U 2>/dev/null | grep -E \" uid:$u(,|$)\" | cut -d: -f2 | cut -d' ' -f1)\"; done\n"
        + "KEEP=\"$KEEP $IME $HP $ROLES $ACC $VPN \"\n";
    /* the Google services (kept unless G=0) and the preinstalled apps that run in the background on their own (X=1) */
    static final String GMS_PKGS = "com.google.android.gms com.google.android.gsf com.android.vending com.google.android.play.games";
    static final String EXTRA_PKGS = "com.samsung.android.bixby.agent com.samsung.android.app.spage com.samsung.android.app.tips com.sec.android.app.shealth com.samsung.android.voc com.sec.android.app.samsungapps com.sec.android.app.sbrowser com.google.android.youtube com.google.android.gm com.google.android.googlequicksearchbox com.android.chrome com.google.android.apps.photos com.samsung.android.app.sharelive com.samsung.android.visionintelligence com.facebook.services com.facebook.appmanager";
    /* NEVER, then what may be stopped: G=1 keeps the Google services; X=1 adds the preinstalled background apps. Sets KEEP and
       STOPOK (every third-party app, plus EXTRA). */
    static final String ISO_LISTS = NEVER
            + "[ \"$G\" = 1 ] && KEEP=\"$KEEP " + GMS_PKGS + " \"\n"
            + "EXTRA=\"\"; [ \"$X\" = 1 ] && EXTRA=\"" + EXTRA_PKGS + "\"; [ \"$G\" = 1 ] || EXTRA=\"$EXTRA " + GMS_PKGS + "\"\n"
            + "STOPOK=\" $(pm list packages -3 2>/dev/null | cut -d: -f2 | tr \"\\n\" \" \") $EXTRA \"\n";
    /* how Workstation mode recognises a messaging app (opt-in: their notifications stop while the mode is on) */
    static final String MSG_RE = "messag|chat|signal|telegram|whatsapp|discord|viber|line|skype|slack|teams|snapchat|instagram|facebook|wechat|threema|element|kik|imo|zoom|meet";
    /* where Workstation mode keeps what it changed, so Off puts every app back exactly (phone files: ~/.meridian/<place>/<area>-<id>) */
    static final String WS_SNAP = "MD=\"$HOME/.meridian/core\"; SNAP=\"$MD/workstation-mode.tsv\"; OLD=\"$HOME/.meridian/meridian-mode.tsv\"; [ -s \"$OLD\" ] && [ ! -s \"$SNAP\" ] && mkdir -p \"$MD\" && mv \"$OLD\" \"$SNAP\"\n";
    static final String KEEP_READ = "b=$(am get-standby-bucket com.termux 2>/dev/null); w=$(dumpsys deviceidle whitelist 2>/dev/null | grep -c com.termux); if [ \"$w\" -gt 0 ] && [ \"$b\" = 10 -o \"$b\" = active ]; then echo \"NOW=on\"; else echo \"NOW=off\"; fi; echo \"standby bucket: $b, whitelisted: $w\"\n";

    static {
        add("tune.mon", null, 0, "th=$(dumpsys thermalservice 2>/dev/null | awk '/Current temperatures from HAL:/,/Historical/'); for ty in 0 1 2 3; do echo \"T$ty=$(echo \"$th\" | grep \"mType=$ty\" | head -n1 | sed -n 's/.*mValue=\\([0-9.]*\\).*/\\1/p')\"; done\n"
            + "echo \"BT=$(dumpsys battery 2>/dev/null | awk '/temperature:/ {print $2; exit}')\"; echo \"BMV=$(dumpsys battery 2>/dev/null | awk '/^ *voltage:/ {print $2; exit}')\"; echo \"FIX=$(cat /data/local/tmp/.meridian/fixperf 2>/dev/null)\"\n"
            + "for c in /sys/devices/system/cpu/cpu[0-9]*; do [ -d $c/cpufreq ] || continue; echo \"C=${c##*cpu}|$(cat $c/cpufreq/scaling_cur_freq 2>/dev/null)|$(cat $c/cpufreq/scaling_min_freq 2>/dev/null)|$(cat $c/cpufreq/scaling_max_freq 2>/dev/null)|$(cat $c/cpufreq/scaling_governor 2>/dev/null)|$(cat $c/cpufreq/cpuinfo_min_freq 2>/dev/null)|$(cat $c/cpufreq/cpuinfo_max_freq 2>/dev/null)\"; done\n"
            + PW_MON);
        add("tune.thr", null, 0, "n=0; for c in /sys/class/thermal/cooling_device*; do s=$(cat $c/cur_state 2>/dev/null); m=$(cat $c/max_state 2>/dev/null); if [ \"${s:-0}\" -gt 0 ] 2>/dev/null; then echo \"$(cat $c/type 2>/dev/null): state $s of $m\"; n=$((n+1)); fi; done; [ $n -eq 0 ] && echo \"NONE\"\n");
        add("tune.freqs", null, 0, "for p in /sys/devices/system/cpu/cpufreq/policy*; do echo \"P|${p##*policy}|$(cat $p/related_cpus 2>/dev/null)|$(cat $p/scaling_available_frequencies 2>/dev/null)\"; done; echo \"G|$(cat /sys/kernel/gpu/gpu_freq_table 2>/dev/null)\"; echo \"GV|$(cat /sys/kernel/gpu/gpu_volt_table 2>/dev/null | tr \"\\n\" \" \")\"; for r in /sys/class/regulator/regulator.*; do uv=$(cat $r/microvolts 2>/dev/null); [ -n \"$uv\" ] && echo \"R|$(cat $r/name 2>/dev/null)|$((uv/1000))\"; done\n");
        add("tune.top", null, 0, "top -b -n 1 2>/dev/null | head -60\n");
        add("tune.battery", null, 0, "dumpsys battery 2>/dev/null\n");
        add("tune.policy", null, 0, "p=/sys/devices/system/cpu/cpufreq/policy$1; echo \"now $(cat $p/scaling_cur_freq) \u00b7 limit $(cat $p/scaling_max_freq) \u00b7 min $(cat $p/scaling_min_freq) \u00b7 hardware max $(cat $p/cpuinfo_max_freq) kHz\"\n", new Arg("ID", Pattern.compile("[0-9]{1,2}")));
        add("tune.gpuLive", null, 0, "P=\"$1\"; node(){ case \"$1\" in /*) echo \"$1\";; *) echo \"$P/$1\";; esac; }\n"
            + "echo \"CUR=$(cat \"$(node \"$2\")\" 2>/dev/null)\"; echo \"MIN=$(cat \"$(node \"$3\")\" 2>/dev/null)\"; echo \"MAX=$(cat \"$(node \"$4\")\" 2>/dev/null)\"; echo \"GOV=$(cat \"$(node \"$5\")\" 2>/dev/null)\"\n"
            + "for f in gpu_busy gpu_utilization utilization gpu_load load gpubusy ../gpubusy; do if [ -r \"$P/$f\" ]; then echo \"BUSY=$(cat \"$P/$f\" 2>/dev/null | head -1)\"; break; fi; done\n"
            + "for z in /sys/class/thermal/thermal_zone*; do ty=$(cat $z/type 2>/dev/null); case \"$ty\" in *gpu*|*GPU*|*g3d*|*G3D*) echo \"TEMP=$(cat $z/temp 2>/dev/null)\"; break;; esac; done\n", new Arg("DIR", SYS), new Arg("CUR", NODE), new Arg("MIN", NODE), new Arg("MAX", NODE), new Arg("GOV", NODE));
        add("tune.tele", null, 0, "echo \"@STAT\"; head -n 14 /proc/stat\n"
            + "for c in /sys/devices/system/cpu/cpu[0-9]*; do n=${c##*cpu}; echo \"F $n $(cat $c/cpufreq/scaling_cur_freq 2>/dev/null || echo 0) $(cat $c/cpufreq/cpuinfo_max_freq 2>/dev/null || echo 0) $(cat $c/online 2>/dev/null || echo 1)\"; done\n"
            + "grep -E \"^(MemTotal|MemAvailable|GpuFreePagePool|GPUReclaim|SwapTotal|SwapFree):\" /proc/meminfo\n"
            + "g=/sys/kernel/gpu; [ -d $g ] || g=/sys/class/kgsl/kgsl-3d0\n"
            + "for f in gpu_busy gpu_utilization utilization gpu_load load gpu_busy_percentage gpubusy; do if [ -r $g/$f ]; then echo \"GB $(head -n1 $g/$f 2>/dev/null)\"; break; fi; done\n"
            + "echo \"GV $(cat $g/gpu_governor 2>/dev/null || cat $g/devfreq/governor 2>/dev/null)\"\n"
            + "b=/sys/class/power_supply/battery; echo \"BAT $(cat $b/current_now 2>/dev/null) $(cat $b/voltage_now 2>/dev/null) $(cat $b/temp 2>/dev/null) $(cat $b/status 2>/dev/null)\"\n"
            + "for z in /sys/class/thermal/thermal_zone*; do echo \"T $(cat $z/type 2>/dev/null) $(cat $z/temp 2>/dev/null)\"; done\n"
            + "echo \"TS $(dumpsys thermalservice 2>/dev/null | grep -m1 -i \"Thermal Status\" | grep -oE \"[0-9]+\" | head -1)\"\n"
            + "if [ \"$1\" = 1 ]; then echo \"FG $(dumpsys activity activities 2>/dev/null | grep -m1 -E \"topResumedActivity|mResumedActivity\" | grep -oE \"[A-Za-z0-9_.]+/\" | head -n1 | tr -d /)\"; fi\n", new Arg("FG", Pattern.compile("0|1")));
        add("tune.profile.now", null, 0, "echo \"NOW=$(cat /data/local/tmp/.meridian/profile 2>/dev/null || echo normal)\"\n");
        add("tune.profile", null, 0, PROF_FN
            + "B=$(snap)\n"
            + ALIVE
            + "p_$1 >/dev/null 2>&1\n"
            + "echo $1 > $MD/profile; rm -f $MD/therm; alive > $MD/alive\n"
            + "sleep 5\n"
            + "A=$(snap)\n"
            + "echo \"Before: $B\"\n"
            + "echo \"After:  $A\"\n"
            + "[ \"$A\" = \"$B\" ] && echo \"SAME\"\n"
            + "echo \"NOW=$1\"\n", new Arg("V", Pattern.compile("normal|model|perf|free|gentle|cool")));
        /* what the last restart took away, put back as the owner had it. Says nothing changed when the system is still the one it was applied in */
        add("tune.again", null, 0, PROF_FN + ALIVE
            + "S=$(alive); [ \"$S\" = \"$(cat $MD/alive 2>/dev/null)\" ] && { echo SAME; exit 0; }\n"
            + "echo \"$S\" > $MD/alive; D=\"\"; P=$(cat $MD/profile 2>/dev/null); X=$(cat $MD/fixperf 2>/dev/null); T=$(cat $MD/therm 2>/dev/null); G=$MD/heatguard\n"
            + "case \"$P\" in perf|free|model|gentle|cool) p_$P >/dev/null 2>&1; D=\"$D profile=$P\";; esac\n"
            + "[ \"$X\" = true ] && [ \"$P\" != model ] && { p_fixed >/dev/null 2>&1; D=\"$D fixed=on\"; }\n"
            + "case \"$T\" in [0-4]) cmd thermalservice override-status $T >/dev/null 2>&1; D=\"$D thermal=$T\";; esac\n"
            + "if [ -f $G/pid ] && [ -f $G/guard.sh ] && [ -s $G/limits ] && ! grep -qa guard.sh /proc/$(cat $G/pid)/cmdline 2>/dev/null; then setsid sh $G/guard.sh $G $(cat $G/limits) >/dev/null 2>&1 </dev/null & echo $! > $G/pid; D=\"$D guard=on\"; fi\n"
            + "echo \"AGAIN=${D# }\"\n");
        add("tune.loadtest", null, 0, "d=$1; cd /sys/devices/system/cpu/cpufreq\n"
            + "pkill -f meridian-burn 2>/dev/null\n"
            + "echo \"FIX=$(cat /data/local/tmp/.meridian/fixperf 2>/dev/null)\"\n"
            + "for p in policy*; do echo \"L|${p#policy}|$(cat $p/scaling_max_freq 2>/dev/null)|$(cat $p/cpuinfo_max_freq 2>/dev/null)|$(cat $p/related_cpus 2>/dev/null)\"; done\n"
            + "for p in policy*; do c=${p#policy}; m=$(printf %x $((1 << c))); taskset $m timeout $d sh -c \"while :; do :; done # meridian-burn\" >/dev/null 2>&1 & done\n"
            + "i=0; while [ $i -lt $d ]; do\n"
            + "  for p in policy*; do echo \"S|${p#policy}|$i|$(cat $p/scaling_cur_freq 2>/dev/null)\"; done\n"
            + "  t=$(dumpsys thermalservice 2>/dev/null | awk '/Current temperatures from HAL:/,/Historical/' | grep \"mType=0\" | sed -n 's/.*mValue=\\([0-9.]*\\).*/\\1/p' | sort -nr | head -n 1)\n"
            + "  echo \"T|$i|$t|$(cat /sys/kernel/gpu/gpu_clock 2>/dev/null)\"\n"
            + "  sleep 1; i=$((i + 1))\n"
            + "done\n"
            + "pkill -f meridian-burn 2>/dev/null\n"
            + "echo \"NOW=done\"\n", new Arg("SEC", Pattern.compile("10|20|30")));
        add("tune.loadstop", null, 0, "pkill -f meridian-burn 2>/dev/null; echo \"NOW=done\"\n");
        add("tune.fixperf.now", null, 0, "echo \"NOW=$(cat /data/local/tmp/.meridian/fixperf 2>/dev/null || echo false)\"\n");
        add("tune.fixperf", null, 0, ALIVE + "cmd power set-fixed-performance-mode-enabled $1 && { mkdir -p /data/local/tmp/.meridian 2>/dev/null; echo $1 > /data/local/tmp/.meridian/fixperf 2>/dev/null; alive > $MD/alive; echo \"NOW=$1\"; }\n", new Arg("V", Pattern.compile("true|false")));
        add("tune.setting.now", null, 0, SETTING
            + "v=$(settings get $NS $K 2>/dev/null); [ -z \"$v\" ] || [ \"$v\" = null ] && v=$DEF; echo \"NOW=$v\"\n", new Arg("KEY", Pattern.compile("enhcpu|gametemp")));
        add("tune.setting", null, 0, SETTING
            + "settings put $NS $K $2 >/dev/null 2>&1\n"
            + "v=$(settings get $NS $K 2>/dev/null); echo \"NOW=$v\"\n", new Arg("KEY", Pattern.compile("enhcpu|gametemp")), new Arg("V", Pattern.compile("0|1")));
        add("tune.therm.now", null, 0, "echo \"NOW=$(dumpsys thermalservice 2>/dev/null | grep -m1 \"Thermal Status:\" | sed \"s/.*: *//\")\"\n");
        add("tune.therm", null, 0, ALIVE + "cmd thermalservice override-status $1 && { echo $1 > $MD/therm; alive > $MD/alive; }\n"
            + "echo \"NOW=$(dumpsys thermalservice 2>/dev/null | grep -m1 \"Thermal Status:\" | sed \"s/.*: *//\")\"\n", new Arg("V", Pattern.compile("[0-4]")));
        add("tune.therm.reset", null, 0, "cmd thermalservice reset; rm -f /data/local/tmp/.meridian/therm\n"
            + "echo \"NOW=$(dumpsys thermalservice 2>/dev/null | grep -m1 \"Thermal Status:\" | sed \"s/.*: *//\")\"\n");
        add("tune.heatguard.now", null, 0, "G=/data/local/tmp/.meridian/heatguard; if [ -f $G/pid ] && kill -0 $(cat $G/pid) 2>/dev/null; then echo \"NOW=on\"; else echo \"NOW=off\"; fi; echo \"LIMITS=$(cat $G/limits 2>/dev/null)\"; cat $G/status 2>/dev/null\n");
        add("tune.heatguard.off", null, 0, PROF_FN
            + HG_STOP
            + "echo \"NOW=off\"\n");
        add("tune.heatguard", null, 0, PROF_FN
            + HG_STOP
            + "cat > $G/fn.sh <<'PROFS'\n"
            + PROF_FN
            + "PROFS\n"
            + "cat > $G/guard.sh <<'GUARD'\n"
            + "G=\"$1\"; LC=$2; LG=$3; LB=$4; ACT=$5; . $G/fn.sh\n"
            + "BACK=$(cat $MD/profile 2>/dev/null || echo normal); MODE=ok\n"
            + "while true; do\n"
            + "  th=$(dumpsys thermalservice 2>/dev/null | awk '/Current temperatures from HAL:/,/Historical/')\n"
            + "  tc=$(echo \"$th\" | grep \"mType=0\" | sed -n 's/.*mValue=\\([0-9]*\\).*/\\1/p' | sort -nr | head -n1)\n"
            + "  tg=$(echo \"$th\" | grep \"mType=1\" | sed -n 's/.*mValue=\\([0-9]*\\).*/\\1/p' | sort -nr | head -n1)\n"
            + "  tb=$(echo \"$th\" | grep \"mType=2\" | sed -n 's/.*mValue=\\([0-9]*\\).*/\\1/p' | sort -nr | head -n1)\n"
            + "  [ -z \"$tb\" ] && tb=$(( $(dumpsys battery | awk '/temperature:/ {print $2; exit}') / 10 ))\n"
            + "  if [ \"${tc:-0}\" -ge \"$LC\" ] || [ \"${tg:-0}\" -ge \"$LG\" ] || [ \"${tb:-0}\" -ge \"$LB\" ]; then\n"
            + "    [ \"$MODE\" = hot ] || { p_$ACT >/dev/null 2>&1; MODE=hot; }\n"
            + "  elif [ \"${tc:-0}\" -le $((LC-5)) ] && [ \"${tg:-0}\" -le $((LG-5)) ] && [ \"${tb:-0}\" -le $((LB-5)) ]; then\n"
            + "    [ \"$MODE\" = hot ] && { p_$BACK >/dev/null 2>&1; echo $BACK > $MD/profile; MODE=ok; }\n"
            + "  fi\n"
            + "  echo \"$(date +%H:%M:%S) CPU ${tc:-?} C, GPU ${tg:-?} C, battery ${tb:-?} C, $MODE\" > \"$G/status\"\n"
            + "  sleep 2\n"
            + "done\n"
            + "GUARD\n"
            + "echo \"$1 $2 $3 $4\" > $G/limits\n"
            + "setsid sh $G/guard.sh $G $1 $2 $3 $4 >/dev/null 2>&1 </dev/null &\n"
            + "echo $! > $G/pid\n"
            + "sleep 1; if kill -0 $(cat $G/pid) 2>/dev/null; then echo \"NOW=on\"; else echo \"NOW=off\"; echo \"MERIDIAN_REFUSED heat-guard\"; fi\n", new Arg("CPU", Pattern.compile("3[0-9]|[4-9][0-9]|10[0-9]|110")), new Arg("GPU", Pattern.compile("3[0-9]|[4-9][0-9]|10[0-9]|110")), new Arg("BAT", Pattern.compile("3[0-9]|[4-8][0-9]|9[0-5]")), new Arg("ACT", Pattern.compile("fixed|gentle|cool")));
        add("tune.freeram", null, 0, "mem(){ a=$(awk '/^(MemAvailable|GpuFreePagePool|GPUReclaim):/ {n += $2} END {print n + 0}' /proc/meminfo); s=$(grep SwapFree: /proc/meminfo | awk '{print $2}'); echo \"$((a/1024)) MB available, swap free $((s/1024)) MB\"; }\n"
            + "echo \"Before: $(mem)\"\n"
            + "K=$(settings get secure default_input_method 2>/dev/null | cut -d/ -f1); for p in $(pm list packages -3 2>/dev/null | cut -d: -f2); do case \"$p\" in com.meridian.*|com.termux*|\"$K\") ;; *) am kill \"$p\" 2>/dev/null;; esac; done >/dev/null 2>&1; sleep 1\n"
            + "echo \"After: $(mem)\"\n"
            + "echo \"NOW=done\"\n");
        add("tune.sync", null, 0, "sync; echo \"NOW=done\"\n");
        add("tune.power.now", null, 0, "echo \"NOW=$(settings get global low_power 2>/dev/null)\"\n");
        add("tune.power", null, 0, "cmd power set-mode $1\n"
            + "echo \"NOW=$(settings get global low_power 2>/dev/null)\"\n", new Arg("V", Pattern.compile("0|1")));
        add("tune.bench.now", null, 0, BENCH_READ);
        add("tune.bench", null, 0, "if [ \"$1\" = on ]; then\n"
            + BENCH_ON
            + "else\n"
            + BENCH_OFF
            + "fi\n"
            + BENCH_READ, new Arg("V", Pattern.compile("on|off")));
        add("tune.restrict.now", null, 0, "v=$(settings get global restricted_device_performance 2>/dev/null); [ -z \"$v\" ] || [ \"$v\" = null ] && v=default; echo \"NOW=$v\"\n");
        add("tune.restrict", null, 0, "if [ \"$1\" = default ]; then settings delete global restricted_device_performance >/dev/null 2>&1; else settings put global restricted_device_performance 0,0 >/dev/null 2>&1; fi\n"
            + "v=$(settings get global restricted_device_performance 2>/dev/null); [ -z \"$v\" ] || [ \"$v\" = null ] && v=default; echo \"NOW=$v\"\n", new Arg("V", Pattern.compile("default|0,0")));
        add("tune.gos.now", null, 0, "echo \"NOW=$(dumpsys package com.samsung.android.game.gos 2>/dev/null | grep -m1 -o \"suspended=[a-z]*\" | cut -d= -f2)\"\n");
        add("tune.gos", null, 0, "if [ \"$1\" = true ]; then cmd package suspend com.samsung.android.game.gos >/dev/null 2>&1; else cmd package unsuspend com.samsung.android.game.gos >/dev/null 2>&1; fi\n"
            + "echo \"NOW=$(dumpsys package com.samsung.android.game.gos 2>/dev/null | grep -m1 -o \"suspended=[a-z]*\" | cut -d= -f2)\"\n", new Arg("V", Pattern.compile("true|false")));
        /* Samsung's own heat service. On the S26 the allowed clock fell from 2880 to 1824 MHz within 12 seconds (28 December); that this service did
           it is likely, not proven, and on a Snapdragon tablet with One UI 8 it was running again within a minute after "off". So the page always
           shows the state read now. The chip's own protection in the kernel is not touched */
        add("tune.siop.now", null, 0, "if pm list packages -d 2>/dev/null | grep -q com.sec.android.sdhms; then echo \"NOW=off\"; elif pm list packages 2>/dev/null | grep -q com.sec.android.sdhms; then echo \"NOW=on\"; else echo \"NOW=none\"; fi\n");
        add("tune.siop", null, 0, "if [ \"$1\" = off ]; then pm disable-user --user 0 com.sec.android.sdhms >/dev/null 2>&1; am force-stop com.sec.android.sdhms >/dev/null 2>&1; else pm enable com.sec.android.sdhms >/dev/null 2>&1; fi\n"
            + "if pm list packages -d 2>/dev/null | grep -q com.sec.android.sdhms; then echo \"NOW=off\"; else echo \"NOW=on\"; fi\n", new Arg("V", Pattern.compile("on|off")));
        add("tune.samstop", null, 0, "for k in com.samsung.android.game.gos com.sec.android.sdhms com.samsung.android.game.gametools; do am force-stop $k >/dev/null 2>&1; done\n"
            + "echo \"NOW=done\"\n"
            + "echo \"still running: $(pidof com.samsung.android.game.gos com.sec.android.sdhms com.samsung.android.game.gametools 2>/dev/null)\"\n");
        add("tune.phantom.now", null, 0, "v=$(device_config get activity_manager max_phantom_processes 2>/dev/null); [ \"$v\" = 2147483647 ] && echo \"NOW=off\" || echo \"NOW=on\"\n");
        add("tune.phantom", null, 0, "if [ \"$1\" = off ]; then device_config set_sync_disabled_for_tests persistent; device_config put activity_manager max_phantom_processes 2147483647; settings put global settings_enable_monitor_phantom_procs false\n"
            + "else device_config put activity_manager max_phantom_processes 32; settings put global settings_enable_monitor_phantom_procs true; device_config set_sync_disabled_for_tests none; fi\n"
            + "x=$(device_config get activity_manager max_phantom_processes 2>/dev/null); [ \"$x\" = 2147483647 ] && echo \"NOW=off\" || echo \"NOW=on\"\n", new Arg("V", Pattern.compile("on|off")));
        add("tune.keep.now", null, 0, KEEP_READ);
        add("tune.keep", null, 0, "if [ \"$1\" = on ]; then dumpsys deviceidle whitelist +com.termux >/dev/null 2>&1; for op in RUN_IN_BACKGROUND RUN_ANY_IN_BACKGROUND WAKE_LOCK; do cmd appops set com.termux $op allow; done; am set-standby-bucket com.termux active; cmd activity set-inactive com.termux false\n"
            + "else dumpsys deviceidle whitelist -com.termux >/dev/null 2>&1; for op in RUN_IN_BACKGROUND RUN_ANY_IN_BACKGROUND WAKE_LOCK; do cmd appops set com.termux $op default; done; am set-standby-bucket com.termux working_set; fi\n"
            + KEEP_READ, new Arg("V", Pattern.compile("on|off")));
        add("tune.prime.now", null, 0, "P=$(cat /data/local/tmp/.meridian/topcpu 2>/dev/null); [ -n \"$P\" ] || { P=$(for c in /sys/devices/system/cpu/cpu[0-9]*; do echo \"$(cat $c/cpufreq/cpuinfo_max_freq 2>/dev/null || echo 0) ${c##*cpu}\"; done | sort -n | tail -n 2 | awk 'NR==1{a=$1} NR==2{if ($1>a) print $2}'); [ -n \"$P\" ] && mkdir -p /data/local/tmp/.meridian && echo \"$P\" > /data/local/tmp/.meridian/topcpu; }\n"
            + "echo \"NOW=$(cat /sys/devices/system/cpu/cpu$P/online 2>/dev/null)\"; echo \"CPU $P\"\n");
        add("tune.clocks", null, 0, "for p in /sys/devices/system/cpu/cpufreq/policy*; do [ -d $p ] || continue; echo \"P|$p|$(cat $p/scaling_available_frequencies 2>/dev/null)|$(cat $p/scaling_available_governors 2>/dev/null)|$(cat $p/scaling_min_freq 2>/dev/null)|$(cat $p/cpuinfo_max_freq 2>/dev/null)\"; done\n"
            + "echo \"S|$(cat /sys/kernel/gpu/gpu_freq_table 2>/dev/null)\"\n"
            + "d=$(ls -d /sys/class/devfreq/*gpu* /sys/devices/platform/*.sgpu/devfreq/* /sys/class/kgsl/kgsl-3d0/devfreq 2>/dev/null | head -n 1); [ -n \"$d\" ] && echo \"D|$d|$(cat $d/available_frequencies 2>/dev/null)|$(cat $d/available_governors 2>/dev/null)\"\n");
        add("tune.resetAll", null, 0, "cmd thermalservice reset >/dev/null 2>&1; rm -f /data/local/tmp/.meridian/therm\n"
            + "cmd power set-mode 0 >/dev/null 2>&1\n"
            + "cmd power set-fixed-performance-mode-enabled false >/dev/null 2>&1; echo false > /data/local/tmp/.meridian/fixperf 2>/dev/null\n"
            + "settings put global sem_enhanced_cpu_responsiveness 0 >/dev/null 2>&1\n"
            + "settings put secure game_auto_temperature_control 1 >/dev/null 2>&1\n"
            + "cmd package unsuspend com.samsung.android.game.gos >/dev/null 2>&1; pm enable com.sec.android.sdhms >/dev/null 2>&1\n"
            + "{\n"
            + BENCH_OFF
            + "} >/dev/null 2>&1\n"
            + PROF_FN
            + HG_STOP
            + "p_normal >/dev/null 2>&1; echo normal > $MD/profile\n"
            + "G=\"$HOME/.meridian/heatguard\"; [ -f \"$G/pid\" ] && kill $(cat \"$G/pid\") >/dev/null 2>&1; rm -f \"$G/pid\"\n"
            + "echo \"NOW=done\"\n");
        add("disp.refresh.now", null, 0, "echo \"NOW=$(settings get system peak_refresh_rate 2>/dev/null)\"\n");
        add("disp.refresh", null, 0, "settings put system peak_refresh_rate $1.0\n"
            + "if [ \"$1\" = 60 ]; then settings put system min_refresh_rate 60.0; else settings put system min_refresh_rate 0.0; fi\n"
            + "echo \"NOW=$(settings get system peak_refresh_rate)\"\n", new Arg("V", Pattern.compile("120|90|60")));
        add("disp.refresh.reset", null, 0, "settings delete system peak_refresh_rate; settings delete system min_refresh_rate\n"
            + "echo \"NOW=$(settings get system peak_refresh_rate 2>/dev/null)\"\n");
        add("disp.anim.now", null, 0, "echo \"NOW=$(settings get global window_animation_scale 2>/dev/null)\"\n");
        add("disp.anim", null, 0, "settings put global window_animation_scale $1; settings put global transition_animation_scale $1; settings put global animator_duration_scale $1\n"
            + "echo \"NOW=$(settings get global window_animation_scale 2>/dev/null)\"\n", new Arg("V", Pattern.compile("1|0\\.5|0")));
        add("disp.res.now", null, 0, "echo \"NOW=$(wm size 2>/dev/null | tail -n1 | sed 's/.*: //')\"\n");
        add("disp.res", null, 0, "if [ \"$1\" = reset ]; then wm size reset; wm density reset\n"
            + "else s=$(wm size | grep -m1 Physical | grep -oE '[0-9]+x[0-9]+'); w=${s%x*}; h=${s#*x}; d=$(wm density | grep -m1 Physical | grep -oE '[0-9]+')\n"
            + "  wm size $(awk -v a=$w -v k=$1 'BEGIN{printf \"%d\", a*k}')x$(awk -v a=$h -v k=$1 'BEGIN{printf \"%d\", a*k}'); wm density $(awk -v a=$d -v k=$1 'BEGIN{printf \"%d\", a*k}'); fi\n"
            + "echo \"NOW=$(wm size | tail -n1)\"\n", new Arg("V", Pattern.compile("reset|0\\.85|0\\.75|0\\.67")));
        add("game.mode.now", null, 0, "p=$(cat /data/local/tmp/meridian-gm 2>/dev/null); [ -n \"$p\" ] && echo \"NOW=$(dumpsys game 2>/dev/null | grep -A6 \"$p\" | tr -s \" \" | head -n 6 | tr \"\\n\" \" \")\"\n");
        add("game.mode", null, 0, "case \"$2\" in 1) MN=standard;; 2) MN=performance;; *) MN=battery;; esac\n"
            + "cmd game mode $MN \"$1\"\n"
            + "if [ \"$4\" = 0 ]; then cmd game set --mode $2 --downscale $3 \"$1\"; else cmd game set --mode $2 --downscale $3 --fps $4 \"$1\"; fi\n"
            + "echo \"$1\" > /data/local/tmp/meridian-gm\n"
            + "echo \"NOW=$(cmd game list-modes \"$1\" 2>/dev/null | head -n 2 | tr \"\\n\" \" \")\"\n", new Arg("PKG", PKG), new Arg("MODE", Pattern.compile("1|2|3")), new Arg("DS", Pattern.compile("1\\.0|0\\.[5-9]")), new Arg("FPS", Pattern.compile("0|30|40|45|60|90|120")));
        add("game.mode.reset", null, 0, "cmd game reset \"$1\"; cmd game mode standard \"$1\"\n", new Arg("PKG", PKG));
        add("iso.run", new Arg("PKG", PKG), 64, "G=$1; X=$2; shift 2; KEEPX=\"$*\"\n"
            + ISO_LISTS
            + "B=$(awk '/^(MemAvailable|GpuFreePagePool|GPUReclaim):/ {n += $2} END {print n + 0}' /proc/meminfo); echo \"MEMB $B\"\n"
            + "for p in $(ps -A -o NAME 2>/dev/null | grep -E \"^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+\" | sed \"s/:.*//\" | sort -u); do\n"
            + "  case \"$p\" in *clock*|*alarm*) continue;; esac\n"
            + "  case \"$KEEP\" in *\" $p \"*) continue;; esac\n"
            + "  case \"$STOPOK\" in *\" $p \"*) am force-stop \"$p\" 2>/dev/null && echo \"STOP $p\";; esac\n"
            + "done\n"
            + "sleep 3; A=$(awk '/^(MemAvailable|GpuFreePagePool|GPUReclaim):/ {n += $2} END {print n + 0}' /proc/meminfo); echo \"MEMA $A\"\n", new Arg("GMS", Pattern.compile("0|1")), new Arg("EXTRAS", Pattern.compile("0|1")));
        add("iso.watch", new Arg("PKG", PKG), 64, "cat > /data/local/tmp/meridian-isolate.sh <<'MERIDIAN_EOS'\n"
            + "G=$1; X=$2; shift 2; T=\" $* \"; KEEPX=\"$*\"; miss=0\n"
            + "while :; do\n"
            + "  fg=$(dumpsys activity activities 2>/dev/null | grep -m1 -E \"topResumedActivity|mResumedActivity\" | grep -oE \"[A-Za-z0-9_.]+/\" | head -n1 | tr -d /)\n"
            + "  case \"$T\" in *\" $fg \"*) miss=0\n"
            + ISO_LISTS
            + "    for p in $(ps -A -o NAME 2>/dev/null | grep -E \"^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+\" | sed \"s/:.*//\" | sort -u); do\n"
            + "      case \"$KEEP\" in *\" $p \"*) continue;; esac\n"
            + "      case \"$STOPOK\" in *\" $p \"*) am force-stop \"$p\" 2>/dev/null;; esac\n"
            + "    done\n"
            + "  ;; *) miss=$((miss+1)); [ $miss -ge 12 ] && exit 0;; esac\n"
            + "  sleep 15\n"
            + "done\n"
            + "MERIDIAN_EOS\n"
            + "pkill -f meridian-isolate.sh 2>/dev/null; (nohup sh /data/local/tmp/meridian-isolate.sh \"$@\" >/dev/null 2>&1 &)\n"
            + "sleep 1; echo \"WATCH $(pgrep -f meridian-isolate.sh | head -n1)\"\n", new Arg("GMS", Pattern.compile("0|1")), new Arg("EXTRAS", Pattern.compile("0|1")));
        add("iso.stop", null, 0, "pkill -f meridian-isolate.sh 2>/dev/null; echo OK\n");
        add("rec.list", null, 0, "ls -1 /data/local/tmp/meridian-rec/*.rec 2>/dev/null; true\n");
        add("rec.pid", null, 0, "cat /data/local/tmp/meridian-rec.pid 2>/dev/null; true\n");
        add("rec.size", null, 0, "wc -c < \"$1\"\n", new Arg("FILE", Pattern.compile("/data/local/tmp/meridian-rec/[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)*\\.[0-9]+\\.rec")));
        add("rec.part", null, 0, "tail -c +$2 \"$1\" | head -c 400000\n", new Arg("FILE", Pattern.compile("/data/local/tmp/meridian-rec/[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)*\\.[0-9]+\\.rec")), new Arg("FROM", Pattern.compile("[1-9][0-9]{0,11}")));
        add("fp.policies", null, 0, "for d in /sys/devices/system/cpu/cpufreq/policy*; do echo \"POL ${d##*policy} $(cat $d/related_cpus) $(cat $d/cpuinfo_max_freq)\"; done; echo \"BST $(cat /sys/class/power_supply/battery/status)\"\n");
        add("fp.run", new Arg("CPU", Pattern.compile("[0-9]{1,2}")), 16, "BYTES=$1; shift\n"
            + "b=/sys/class/power_supply/battery\n"
            + "I=\"\"; for i in 1 2 3 4 5 6 7 8 9 10 11 12; do I=\"$I $(cat $b/current_now)\"; sleep 0.25; done; echo \"IDLE $I $(cat $b/voltage_now)\"\n"
            + "T0=$(cut -d\" \" -f1 /proc/uptime); B0=$(cat $b/temp)\n"
            + "P=\"\"\n"
            + "for c in \"$@\"; do taskset $(printf %x $((1 << c))) sh -c \"head -c $BYTES /dev/zero | md5sum >/dev/null\" & P=\"$P $!\"; done\n"
            + "alive() { for p in $P; do [ -d /proc/$p ] && return 0; done; return 1; }\n"
            + "R=\"\"; F=\"\"; while alive; do R=\"$R $(cat $b/current_now)\"; F=\"$F $(cat /sys/devices/system/cpu/cpu$1/cpufreq/scaling_cur_freq)\"; sleep 0.25; done; wait\n"
            + "echo \"RUN $(cut -d\" \" -f1 /proc/uptime) $T0 $B0 $(cat $b/temp) $(cat $b/voltage_now)\"; echo \"CUR $R\"; echo \"FRQ $F\"\n", new Arg("BYTES", Pattern.compile("[1-9][0-9]{0,10}")));
        /* Workstation mode (Core only): every app that may be stopped (third-party apps and the preinstalled background apps,
           the never-touch list excepted) is stopped once and kept from running in the background (appops
           RUN_ANY_IN_BACKGROUND ignore, standby bucket restricted) until it is switched off. Before anything changes, each
           app's previous appops value and bucket go to the snapshot; Off (mode.restore) puts them back and only then drops
           the snapshot. Android keeps them asleep; what is opened later is stopped again by mode.keep. Messaging apps only when the owner picked them ($1, commas):
           their notifications stop while the mode is on. The Google services are kept: without them other apps' notifications stop. */
        add("mode.state", null, 0, WS_SNAP + "if [ -s \"$SNAP\" ]; then echo ACTIVE; else echo OFF; fi\n");
        add("mode.list", null, 0, "pm list packages -3 2>/dev/null | cut -d: -f2 | grep -Ei '" + MSG_RE + "' | while read p; do [ -n \"$p\" ] && echo \"MSG|$p\"; done\n");
        add("mode.apply", null, 0, WS_SNAP + "TMP=\"$SNAP.tmp\"; mkdir -p \"$MD\" || exit 1\n"
            + "[ -s \"$SNAP\" ] && { echo ACTIVE; exit 0; }\n"
            + "SEL=\",$1,\"; G=1; X=1; KEEPX=\"\"\n"
            + ISO_LISTS
            + "MESSAGING=\",$(pm list packages -3 2>/dev/null | cut -d: -f2 | grep -Ei '" + MSG_RE + "' | tr '\\n' ','),\"\n"
            + ": > \"$TMP\" || exit 1; echo '# Workstation mode snapshot v1' >> \"$TMP\"\n"
            + "for p in $STOPOK; do case \"$p\" in com.meridian.*|com.termux*|'') continue;; esac\n"
            + "  case \"$p\" in *clock*|*alarm*) continue;; esac\n"
            + "  case \"$KEEP\" in *\" $p \"*) continue;; esac\n"
            + "  pm path \"$p\" >/dev/null 2>&1 || continue\n"
            + "  case \"$MESSAGING\" in *\",$p,\"*) case \"$SEL\" in *\",$p,\"*) :;; *) continue;; esac;; esac\n"
            + "  op=$(cmd appops get \"$p\" RUN_ANY_IN_BACKGROUND 2>/dev/null | awk -F': *' '/RUN_ANY_IN_BACKGROUND:/ {split($2,a,/[^a-zA-Z_]/); print a[1]; exit}'); [ -n \"$op\" ] || op=default\n"
            + "  case \"$op\" in allow|ignore|deny|default|foreground) :;; *) echo \"SNAPSHOT_FAILED|$p|appops\"; rm -f \"$TMP\"; exit 1;; esac\n"
            + "  bucket=$(am get-standby-bucket \"$p\" 2>/dev/null); case \"$bucket\" in active) bucket=10;; working_set) bucket=20;; frequent) bucket=30;; rare) bucket=40;; restricted) bucket=45;; never) bucket=50;; esac\n"
            + "  case \"$bucket\" in 5|10|20|30|40|45|50) :;; *) echo \"SNAPSHOT_FAILED|$p|bucket\"; rm -f \"$TMP\"; exit 1;; esac\n"
            + "  printf '%s|%s|%s\\n' \"$p\" \"$op\" \"$bucket\" >> \"$TMP\" || { rm -f \"$TMP\"; exit 1; }\n"
            + "done\n"
            + "mv \"$TMP\" \"$SNAP\" || exit 1\n"
            + "FAIL=0; N=0; while IFS='|' read -r p op bucket; do case \"$p\" in ''|\\#*) continue;; esac\n"
            + "  if ps -A -o NAME 2>/dev/null | grep -Eq \"^$p(:|$)\"; then am force-stop \"$p\" >/dev/null 2>&1 || FAIL=1; fi\n"
            + "  cmd appops set \"$p\" RUN_ANY_IN_BACKGROUND ignore >/dev/null 2>&1 || FAIL=1\n"
            + "  am set-standby-bucket \"$p\" restricted >/dev/null 2>&1 || FAIL=1\n"
            + "  N=$((N+1))\n"
            + "done < \"$SNAP\"\n"
            + "if [ \"$FAIL\" -ne 0 ]; then RFAIL=0; while IFS='|' read -r p op bucket; do case \"$p\" in ''|\\#*) continue;; esac; cmd appops set \"$p\" RUN_ANY_IN_BACKGROUND \"$op\" >/dev/null 2>&1 || RFAIL=1; am set-standby-bucket \"$p\" \"$bucket\" >/dev/null 2>&1 || RFAIL=1; done < \"$SNAP\"; if [ \"$RFAIL\" -ne 0 ]; then echo APPLY_PARTIAL; exit 1; fi; rm -f \"$SNAP\"; echo APPLY_FAILED; exit 1; fi\n"
            + "echo \"ACTIVE $N\"\n", new Arg("MESSAGING", Pattern.compile("([A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+,?)*")));
        /* While the mode is on and Meridian is used, Core calls this about once a minute: an app on the snapshot that runs again
           (opened and left, or woken by another one) is stopped again. Never the app in front, one that plays sound now, or one
           in $1 (the app Online is used from). KEPT how many were stopped, then their names. */
        add("mode.keep", null, 0, WS_SNAP + "[ -s \"$SNAP\" ] || { echo OFF; exit 0; }\n"
            + "F=$(dumpsys activity activities 2>/dev/null | grep -m 1 -E 'topResumedActivity|mResumedActivity' | grep -oE '[A-Za-z0-9_.]+/' | head -n 1 | tr -d /)\n"
            + "[ -n \"$F\" ] || { echo \"KEPT 0\"; exit 0; }\n"
            + "PLAY=\" $(dumpsys media_session 2>/dev/null | awk '/package=/ { sub(/.*package=/, \"\"); p = $1 } /state=PlaybackState/ && /state=(PLAYING|3)[(,]/ { print p }' | tr '\\n' ' ') \"\n"
            + "RUN=\" $(ps -A -o NAME 2>/dev/null | sed 's/:.*//' | sort -u | tr '\\n' ' ') \"; N=0; S=\"\"\n"
            + "while IFS='|' read -r p op bucket; do case \"$p\" in ''|\\#*|\"$F\") continue;; esac\n"
            + "  case \"$RUN\" in *\" $p \"*) :;; *) continue;; esac\n"
            + "  case \"$PLAY,$1,\" in *\" $p \"*|*\",$p,\"*) continue;; esac\n"
            + "  am force-stop \"$p\" >/dev/null 2>&1 </dev/null && { N=$((N+1)); S=\"$S $p\"; }\n"
            + "done < \"$SNAP\"\n"
            + "echo \"KEPT $N$S\"\n", new Arg("KEEP", Pattern.compile("([A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+,?)*")));
        add("mode.restore", null, 0, WS_SNAP + "[ -s \"$SNAP\" ] || { echo OFF; exit 0; }; FAIL=0\n"
            + "while IFS='|' read -r p op bucket; do case \"$p\" in ''|\\#*) continue;; esac; cmd appops set \"$p\" RUN_ANY_IN_BACKGROUND \"$op\" >/dev/null 2>&1 || FAIL=1; am set-standby-bucket \"$p\" \"$bucket\" >/dev/null 2>&1 || FAIL=1; done < \"$SNAP\"\n"
            + "if [ \"$FAIL\" -ne 0 ]; then echo RESTORE_PARTIAL; exit 1; fi; rm -f \"$SNAP\"; echo OFF\n");
        /* Self-Test (Core only, docs/history/reviews/SELFTEST-RECON.md): what a person does on the screen, one fixed entry each.
           Taps and swipes are whole numbers; text is printable ASCII with no quote, backslash, backtick or dollar sign
           (input text reads %s as a space); a key is a number or a KEYCODE_ name. The dump is written under the helper's
           HOME, printed and removed; a screenshot stays a file in Download/Meridian under a selftest- name. */
        add("qa.tap", null, 0, "input tap \"$1\" \"$2\"\n", new Arg("X", QA_N), new Arg("Y", QA_N));
        add("qa.swipe", null, 0, "input swipe \"$1\" \"$2\" \"$3\" \"$4\" \"$5\"\n",
            new Arg("X1", QA_N), new Arg("Y1", QA_N), new Arg("X2", QA_N), new Arg("Y2", QA_N), new Arg("MS", Pattern.compile("[1-9][0-9]{0,3}")));
        add("qa.text", null, 0, "t=$(printf '%s' \"$1\" | sed 's/ /%s/g'); input text \"$t\"\n", new Arg("TEXT", QA_TEXT));
        add("qa.key", null, 0, "input keyevent \"$1\"\n", new Arg("KEY", Pattern.compile("[0-9]{1,3}|KEYCODE_[A-Z0-9_]{1,40}")));
        add("qa.dump", null, 0, "f=\"$HOME/.meridian/qa-dump.xml\"; rm -f \"$f\"\n"
            + "uiautomator dump \"$f\" >/dev/null 2>&1 && cat \"$f\"; r=$?; rm -f \"$f\"; exit $r\n");
        add("qa.shot", null, 0, "d=/sdcard/Download/Meridian; mkdir -p \"$d\" && screencap -p \"$d/$1.png\" && echo \"SAVED $d/$1.png\"\n",
            new Arg("NAME", Pattern.compile("selftest-[0-9]{8}-[0-9]{4,6}-[a-z0-9-]{1,40}")));
        /* only the family's own apps: Self-Test's Recovery never stops a system or other app (docs/history/reviews/SELFTEST-SECURITY.md 4) */
        add("qa.stop", null, 0, "am force-stop \"$1\" && echo \"STOPPED $1\"\n", new Arg("PKG", Pattern.compile("com\\.meridian(\\.[a-z][a-z0-9_]{0,40}){1,3}")));
        add("qa.log", null, 0, "quiet() { grep -vE ' (ConnectivityManager|NetworkSecurityConfig|InsetsController|ViewRootImpl|BLASTBufferQueue|SurfaceComposerClient|InputMethodManager|WindowOnBackDispatcher)[^:]*:'; }\n"   /* Android's own chatter filled every line of it */
            + "p=$(pidof \"$1\" 2>/dev/null | awk '{print $1}')\n"
            + "if [ -n \"$p\" ]; then logcat -d -t 4000 --pid=\"$p\" 2>/dev/null | quiet | tail -n 1500; echo __SYSTEM; logcat -d -t 4000 2>/dev/null | grep -F \"$1\" | tail -n 100; else logcat -d -t 2000 2>/dev/null | grep -F \"$1\" | tail -n 200; fi; true\n", new Arg("PKG", PKG));
        add("qa.screen", null, 0, "echo \"AWAKE=$(dumpsys power 2>/dev/null | grep -m1 -oE 'mWakefulness=[A-Za-z]+' | cut -d= -f2)\"\n"
            + "echo \"LOCK=$(dumpsys window 2>/dev/null | grep -m1 -oE '(isKeyguardShowing|mShowingLockscreen|mDreamingLockscreen)=(true|false)')\"\n");
        add("qa.top", null, 0, "p=$(dumpsys activity activities 2>/dev/null | grep -m1 -oE '(topResumedActivity|mResumedActivity|ResumedActivity)[^\n]* [A-Za-z][A-Za-z0-9_.]*/[A-Za-z0-9_.$]+' | grep -oE '[A-Za-z][A-Za-z0-9_.]*/[A-Za-z0-9_.$]+' | head -n 1 | cut -d/ -f1)\n"
            + "if [ -z \"$p\" ]; then p=$(dumpsys window 2>/dev/null | grep -m1 -oE 'mCurrentFocus=Window\\{[^}]* [A-Za-z][A-Za-z0-9_.]*/[A-Za-z0-9_.$]+' | grep -oE '[A-Za-z][A-Za-z0-9_.]*/[A-Za-z0-9_.$]+' | head -n 1 | cut -d/ -f1); fi\n"
            + "echo \"PKG=$p\"\n");
        /* An agent outside the phone (peer/online PhoneTools), Core only. $1 is the app that has to be in front: one package, or
           "family" for any of the five. The window that has the focus is asked, not the activity: under the notification shade, the
           lock screen or a permission question the app is still the top activity, but the finger would land on the other. While one
           of Meridian's own questions stands in the notifications nothing is touched: it can lie over the app. */
        Arg front = new Arg("APP", Pattern.compile("family|" + PKG.pattern()));
        add("far.tap", null, 0, FAR + FAR_FREE + "input tap \"$2\" \"$3\" && echo \"DONE $FRONT\"\n", front, new Arg("X", QA_N), new Arg("Y", QA_N));
        add("far.swipe", null, 0, FAR + FAR_FREE + "input swipe \"$2\" \"$3\" \"$4\" \"$5\" \"$6\" && echo \"DONE $FRONT\"\n", front,
            new Arg("X1", QA_N), new Arg("Y1", QA_N), new Arg("X2", QA_N), new Arg("Y2", QA_N), new Arg("MS", Pattern.compile("[1-9][0-9]{0,3}")));
        add("far.text", null, 0, FAR + FAR_FREE + "t=$(printf '%s' \"$2\" | sed 's/ /%s/g'); input text \"$t\" && echo \"DONE $FRONT\"\n", front, new Arg("TEXT", QA_TEXT));
        add("far.key", null, 0, FAR + FAR_FREE + "input keyevent \"$2\" && echo \"DONE $FRONT\"\n", front, new Arg("KEY", Pattern.compile("KEYCODE_(BACK|HOME|ENTER|DEL)")));
        add("far.dump", null, 0, FAR + "f=\"$HOME/.meridian/far-dump.xml\"; rm -f \"$f\"\n"
            + "uiautomator dump \"$f\" >/dev/null 2>&1; r=$?; W=$FRONT; far_front; [ \"$FRONT\" = \"$W\" ] || { rm -f \"$f\"; echo \"FRONT $FRONT\"; exit 3; }; cat \"$f\" 2>/dev/null; rm -f \"$f\"; exit $r\n", front);
        /* the app in front is asked again after the picture: what came over it in between is not sent out. A heads-up
           notification does not take the focus, so the shade's window is looked at before and after the picture (far_covered) */
        add("far.shot", null, 0, FAR + FAR_COVER + "f=\"$HOME/.meridian/far-shot.png\"; rm -f \"$f\"\n" + FAR_CLEAR
            + "screencap -p \"$f\" 2>/dev/null; W=$FRONT; far_front; [ \"$FRONT\" = \"$W\" ] || { rm -f \"$f\"; echo \"FRONT $FRONT\"; exit 3; }\n"
            + "far_covered; [ $? -eq 1 ] || { rm -f \"$f\"; echo COVERED; exit 6; }\n"
            + "[ -s \"$f\" ] || { echo NOTHING; exit 1; }; base64 \"$f\"; rm -f \"$f\"\n", front);
        /* a film of the screen, in the phone's own Movies folder, for the owner. It ends by itself: after its seconds, or as soon as
           another app, the notifications or the lock screen is in front. screenrecord closes the file on INT, and stops at 180 s
           (https://developer.android.com/tools/adb#screenrecord). Its watcher keeps no line of this call open. */
        add("far.film", null, 0, FAR + "d=/sdcard/Movies/Meridian; mkdir -p \"$d\"; o=\"$d/$3.mp4\"; pidof screenrecord >/dev/null 2>&1 && { echo FILMING; exit 5; }\n"
            + "( A=$1; S=$2; screenrecord --bit-rate 12000000 --time-limit \"$S\" \"$o\" & p=$!; n=0\n"
            + "  while kill -0 $p 2>/dev/null && [ $n -lt $((S+2)) ]; do sleep 1; n=$((n+1)); far_front\n"
            + "    case \"$A:$FRONT\" in \"$FRONT:$FRONT\"|family:com.meridian.core|family:com.meridian.chat|family:com.meridian.shell.gaming|family:com.meridian.parallel|family:com.meridian.nullcloud) :;; *) kill -2 $p; break;; esac\n"
            + "  done; wait $p; am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d \"file://$o\" ) >/dev/null 2>&1 </dev/null &\n"
            + "echo \"FILM $o\"\n", front, new Arg("SECONDS", Pattern.compile("[5-9]|[1-9][0-9]|1[0-7][0-9]|180")), new Arg("NAME", FILM));
        add("far.cut", null, 0, "p=$(pidof screenrecord) || { echo 'No film is being made.'; exit 0; }; kill -2 $p; sleep 2; echo STOPPED; ls -l /sdcard/Movies/Meridian | tail -n 1\n");
        add("far.keep", null, 0, FAR + FAR_COVER + FAR_CLEAR + "d=/sdcard/Pictures/Meridian; mkdir -p \"$d\"; o=\"$d/$2.png\"; screencap -p \"$o\"; W=$FRONT; far_front; [ \"$FRONT\" = \"$W\" ] || { rm -f \"$o\"; echo \"FRONT $FRONT\"; exit 3; }\n"
            + "far_covered; [ $? -eq 1 ] || { rm -f \"$o\"; echo COVERED; exit 6; }\n"
            + "am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d \"file://$o\" >/dev/null 2>&1; echo \"PICTURE $o\"\n", front, new Arg("NAME", FILM));
        add("far.films", null, 0, "ls -l /sdcard/Movies/Meridian /sdcard/Pictures/Meridian 2>/dev/null; pidof screenrecord >/dev/null 2>&1 && echo 'A film is being made now.'; true\n");
        add("far.open", null, 0, "[ \"$2\" = fresh ] && { am force-stop \"$1\"; sleep 1; }\n"
            + "c=$(cmd package resolve-activity --brief -c android.intent.category.LAUNCHER \"$1\" 2>/dev/null | grep '/' | tail -n 1)\n"
            + "[ -n \"$c\" ] || { echo \"NOT_INSTALLED\"; exit 2; }; am start -W -n \"$c\" 2>&1\n", new Arg("PKG", PKG), new Arg("HOW", Pattern.compile("fresh|on")));
        add("far.stop", null, 0, "am force-stop \"$1\" && echo \"STOPPED $1\"\n", new Arg("PKG", PKG));
        add("far.apps", null, 0, "for p in $(pm list packages -3 2>/dev/null | cut -d: -f2 | sort); do case \"$1:$p\" in all:*|family:com.meridian.*) echo \"$p $(dumpsys package \"$p\" 2>/dev/null | grep -m1 -oE 'versionName=[^ ]+' | cut -d= -f2)\";; esac; done\n",
            new Arg("WHICH", Pattern.compile("all|family")));
        /* only what was added to the phone; never the two this connection stands on */
        add("far.remove", null, 0, "case \"$1\" in com.meridian.core|com.termux*) echo REFUSED; exit 3;; esac\n"
            + "pm list packages -3 2>/dev/null | grep -qx \"package:$1\" || { echo NOT_ADDED; exit 2; }; pm uninstall \"$1\" 2>&1\n", new Arg("PKG", PKG));
        add("far.link", null, 0, "am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d \"$1\" 2>&1; sleep 1\n" + FAR_FRONT + "far_front; echo \"FRONT $FRONT\"\n",
            new Arg("URL", Pattern.compile("https://[A-Za-z0-9.-]{3,200}(:[0-9]{2,5})?(/[A-Za-z0-9_.~:/?#@!&*+,;=%-]{0,1500})?")));
        add("app.launch", null, 0, "c=$(cmd package resolve-activity --brief -c android.intent.category.LAUNCHER \"$1\" 2>/dev/null | grep '/' | tail -n 1)\n"
            + "if [ -n \"$c\" ]; then am start -n \"$c\" >/dev/null 2>&1; else am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p \"$1\" >/dev/null 2>&1; fi; true\n", new Arg("PKG", PKG));
        add("app.background", null, 0, "cmd appops set \"$1\" RUN_ANY_IN_BACKGROUND $2; cmd appops get \"$1\" RUN_ANY_IN_BACKGROUND\n", new Arg("PKG", PKG), new Arg("MODE", Pattern.compile("ignore|allow")));
        add("apps.stop", null, 0, "HOW=$1; G=$3; X=$4; KEEPX=\"\"\n" + ISO_LISTS
            + "if [ \"$2\" = 1 ]; then L=$(ps -A -o NAME 2>/dev/null | grep -E \"^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+\" | sed \"s/:.*//\" | sort -u); else L=$(pm list packages -3 2>/dev/null | cut -d: -f2); fi\n"
            + "N=0\n"
            + "for p in $L; do\n"
            + "  case \"$p\" in com.meridian.*|com.termux*) continue;; esac\n"
            + "  case \"$KEEP\" in *\" $p \"*) continue;; esac\n"
            + "  case \"$STOPOK\" in *\" $p \"*) if [ \"$HOW\" = kill ]; then am kill \"$p\" 2>/dev/null && N=$((N+1)); else am force-stop \"$p\" 2>/dev/null && N=$((N+1)); fi;; esac\n"
            + "done\n"
            + "echo \"STOPPED $N\"\n", new Arg("HOW", Pattern.compile("kill|force-stop")), new Arg("RUNNING", Pattern.compile("0|1")), new Arg("GMS", Pattern.compile("0|1")), new Arg("EXTRAS", Pattern.compile("0|1")));
        /* Room for a model without closing anything: Android itself moves what other apps hold in RAM into the phone's virtual RAM
           ("am compact full PROCESS", source.android.com/docs/core/perf/cached-apps-freezer). The largest first, until UNTIL MB
           are free, for at most 14 s; never the app in front, the keyboard, Core or Termux (the models live there).
           Its answer is what was measured, not what was asked: MOVED apps, free before, free after, moved (MB). */
        add("ram.move", null, 0, "M=\"${MERIDIAN_MEMINFO:-/proc/meminfo}\"; mb() { awk -v k=\"$1:\" '$1 == k { n += $2; f = 1 } k == \"MemAvailable:\" && /^(GpuFreePagePool|GPUReclaim):/ { n += $2 } END { if (f) print int(n / 1024) }' \"$M\"; }\n"
            + "B=$(mb MemAvailable); S=$(mb SwapFree); N=0; E=$(( $(date +%s) + 14 ))\n"
            + "[ \"${S:-0}\" -lt 1024 ] && { echo \"MOVED 0 $B $B 0\"; echo \"NOSWAP\"; exit 0; }\n"
            + "F=$(dumpsys activity activities 2>/dev/null | grep -m 1 -E 'topResumedActivity|mResumedActivity' | grep -oE '[A-Za-z0-9_.]+/' | head -n 1 | tr -d /)\n"
            + "K=$(settings get secure default_input_method 2>/dev/null | cut -d/ -f1)\n"
            + "for p in $(ps -A -o RSS,NAME 2>/dev/null | sort -rn | awk '$1 > 40000 && $2 ~ /^[A-Za-z][A-Za-z0-9_]*[.][A-Za-z0-9_.]+(:[A-Za-z0-9_.]+)?$/ { print $2 }' | head -n 48); do\n"
            + "  case \"${p%%:*}\" in \"$F\"|\"$K\"|com.termux*|com.meridian.core|com.android.systemui) continue;; esac\n"
            + "  [ \"$(mb MemAvailable)\" -ge \"$1\" ] && break\n"
            + "  [ \"$(date +%s)\" -ge \"$E\" ] && break\n"
            + "  am compact full \"$p\" >/dev/null 2>&1 && N=$((N+1))\n"
            + "done\n"
            + "[ \"$N\" -gt 0 ] && sleep 1\n"
            + "V=$((S - $(mb SwapFree))); [ \"$V\" -lt 0 ] && V=0\n"
            + "echo \"MOVED $N $B $(mb MemAvailable) $V\"\n", new Arg("UNTIL", Pattern.compile("\\d{3,6}")));
        /* Who holds the memory now: every process of 60 MB and more, the parts of one app added up, the largest first.
           PSS from Android's own list; it takes a second or two. HELD MB NAME, at most 12 lines. Reads only. */
        add("mem.top", null, 0, "dumpsys -t 12 meminfo 2>/dev/null | awk '/^Total PSS by process:/ { on = 1; next } on && /^[ \t]*$/ { exit }"
            + " on && $1 ~ /K:$/ { k = $1; gsub(/[^0-9]/, \"\", k); n = $2; sub(/:.*/, \"\", n); if (n ~ /^[A-Za-z0-9_.@\\/-]+$/) t[n] += k }"
            + " END { for (n in t) if (t[n] >= 61440) print \"HELD\", int(t[n] / 1024), n }' | sort -k 2 -n -r | head -n 12\n");
        add("doctor.netState", null, 0, "echo \"AIRPLANE=$(settings get global airplane_mode_on)\"\n"
            + "echo \"WIFI=$(settings get global wifi_on)\"\n"
            + "echo \"DATA=$(settings get global mobile_data)\"\n"
            + "s=$(cmd wifi status 2>/dev/null | grep -o 'connected to \"[^\"]*\"' | head -n 1 | cut -d'\"' -f2); echo \"SSID=$s\"\n"
            + "echo \"PDNS=$(settings get global private_dns_mode)\"\n"
            + "echo \"PDNS_HOST=$(settings get global private_dns_specifier)\"\n"
            + "echo \"PROXY=$(settings get global http_proxy)\"\n"
            + "echo \"VPN=$(dumpsys connectivity 2>/dev/null | grep -E \"NetworkAgentInfo.*VPN\" | grep -c CONNECTED)\"\n");
        add("doctor.termuxKeepState", null, 0, "echo \"PHANTOM=$(device_config get activity_manager max_phantom_processes 2>/dev/null)\"\n"
            + "echo \"BUCKET=$(am get-standby-bucket com.termux 2>/dev/null)\"\n"
            + "echo \"WHITELIST=$(dumpsys deviceidle whitelist 2>/dev/null | grep -c com.termux)\"\n");
        add("doctor.heatState", null, 0, "echo \"PROFILE=$(cat /data/local/tmp/.meridian/profile 2>/dev/null || echo normal)\"\n");
        add("doctor.batteryState", null, 0, "echo \"SAVER=$(settings get global low_power)\"\n");
        add("doctor.coreState", null, 0, "echo \"CORE=ok\"\n");
        add("doctor.permState", null, 0, "m=\"\"; for p in com.meridian.chat com.meridian.parallel com.meridian.nullcloud com.meridian.shell.gaming; do pm path $p >/dev/null 2>&1 || continue;\n"
            + "  dumpsys package $p 2>/dev/null | grep -q \"com.termux.permission.RUN_COMMAND: granted=true\" || m=\"$m $p\"; done\n"
            + "echo \"RUN_COMMAND_MISSING=$m\"\n");
        add("doctor.wifiCycle", null, 0, "svc wifi disable\n"
            + "sleep 2\n"
            + "svc wifi enable\n"
            + "sleep 8\n"
            + "echo \"WIFI=$(settings get global wifi_on)\"\n");
        add("doctor.dataCycle", null, 0, "svc data disable\n"
            + "sleep 2\n"
            + "svc data enable\n"
            + "sleep 6\n"
            + "echo \"DATA=$(settings get global mobile_data)\"\n");
        add("doctor.forgetWifi", null, 0, "s=$(cmd wifi status 2>/dev/null | grep -o 'connected to \"[^\"]*\"' | head -n 1 | cut -d'\"' -f2)\n"
            + "[ -n \"$s\" ] || { echo \"No Wi-Fi network is connected.\"; exit 1; }\n"
            + "id=$(cmd wifi list-networks 2>/dev/null | awk -v s=\"$s\" 'NR > 1 && index($0, s) { print $1; exit }')\n"
            + "[ -n \"$id\" ] || { echo \"The saved network $s was not found.\"; exit 1; }\n"
            + "cmd wifi forget-network \"$id\"\n"
            + "echo \"Forgot $s (network $id). Join it again in Settings with its password.\"\n");
        add("doctor.wifiOn", null, 0, "svc wifi enable\n"
            + "sleep 8\n"
            + "echo \"WIFI=$(settings get global wifi_on)\"\n");
        add("doctor.dataOn", null, 0, "svc data enable\n"
            + "sleep 6\n"
            + "echo \"DATA=$(settings get global mobile_data)\"\n");
        add("doctor.airplaneOff", null, 0, "cmd connectivity airplane-mode disable\n"
            + "sleep 8\n"
            + "echo \"AIRPLANE=$(settings get global airplane_mode_on)\"\n");
        add("doctor.airplaneCycle", null, 0, "cmd connectivity airplane-mode enable\n"
            + "sleep 4\n"
            + "cmd connectivity airplane-mode disable\n"
            + "sleep 10\n"
            + "echo \"AIRPLANE=$(settings get global airplane_mode_on)\"\n");
        add("doctor.pdnsAuto", null, 0, "mkdir -p /data/local/tmp/.meridian; [ -f /data/local/tmp/.meridian/pdns-orig ] || echo \"$(settings get global private_dns_mode) $(settings get global private_dns_specifier)\" > /data/local/tmp/.meridian/pdns-orig\n"
            + "settings put global private_dns_mode opportunistic\n"
            + "sleep 3\n"
            + "echo \"PDNS=$(settings get global private_dns_mode)\"\n");
        add("doctor.pdnsRestore", null, 0, "f=/data/local/tmp/.meridian/pdns-orig; [ -f $f ] || { echo \"Nothing saved.\"; exit 1; }\n"
            + "read m h < $f\n"
            + "settings put global private_dns_mode \"$m\"\n"
            + "[ -n \"$h\" ] && [ \"$h\" != null ] && settings put global private_dns_specifier \"$h\"\n"
            + "rm -f $f\n"
            + "echo \"PDNS=$(settings get global private_dns_mode)\"\n");
        add("doctor.proxyClear", null, 0, "mkdir -p /data/local/tmp/.meridian; [ -f /data/local/tmp/.meridian/proxy-orig ] || echo \"$(settings get global http_proxy)\" > /data/local/tmp/.meridian/proxy-orig\n"
            + "settings put global http_proxy :0\n"
            + "sleep 2\n"
            + "echo \"PROXY=$(settings get global http_proxy)\"\n");
        add("doctor.portal", null, 0, "am start -a android.intent.action.VIEW -d http://neverssl.com >/dev/null 2>&1\n"
            + "echo \"Opened. Sign in there, then check again.\"\n");
        add("doctor.phantomOff", null, 0, "device_config set_sync_disabled_for_tests persistent\n"
            + "device_config put activity_manager max_phantom_processes 2147483647\n"
            + "settings put global settings_enable_monitor_phantom_procs false\n"
            + "echo \"PHANTOM=$(device_config get activity_manager max_phantom_processes)\"\n");
        add("doctor.termuxKeep", null, 0, "dumpsys deviceidle whitelist +com.termux >/dev/null 2>&1\n"
            + "for op in RUN_IN_BACKGROUND RUN_ANY_IN_BACKGROUND WAKE_LOCK; do cmd appops set com.termux $op allow; done\n"
            + "am set-standby-bucket com.termux active\n"
            + "cmd activity set-inactive com.termux false\n"
            + "echo \"BUCKET=$(am get-standby-bucket com.termux)\"\n");
        add("doctor.heatCool", null, 0, "mkdir -p /data/local/tmp/.meridian\n"
            + "cmd power set-fixed-performance-mode-enabled false\n"
            + "settings put global sem_enhanced_cpu_responsiveness 0\n"
            + "settings put global sem_power_mode_limited_cpu_enabled 1\n"
            + "settings put global restricted_device_performance 1,1\n"
            + "settings put global low_power 1\n"
            + "cmd thermalservice override-status 3\n"
            + "echo cool > /data/local/tmp/.meridian/profile\n"
            + "echo \"PROFILE=cool\"\n");
        add("doctor.heatNormal", null, 0, "mkdir -p /data/local/tmp/.meridian\n"
            + "cmd thermalservice reset\n"
            + "cmd power set-fixed-performance-mode-enabled false\n"
            + "settings put global sem_enhanced_cpu_responsiveness 0\n"
            + "settings put global sem_power_mode_limited_cpu_enabled 0\n"
            + "settings put global restricted_device_performance 0,0\n"
            + "settings put global low_power 0\n"
            + "settings put secure game_auto_temperature_control 1\n"
            + "echo normal > /data/local/tmp/.meridian/profile\n"
            + "echo \"PROFILE=normal\"\n");
        add("doctor.saverOn", null, 0, "settings put global low_power 1\n"
            + "echo \"SAVER=$(settings get global low_power)\"\n");
        add("doctor.permRunCommand", null, 0, "for p in com.meridian.chat com.meridian.parallel com.meridian.nullcloud com.meridian.shell.gaming; do pm path $p >/dev/null 2>&1 && pm grant $p com.termux.permission.RUN_COMMAND 2>/dev/null && echo \"granted $p\"; done; true\n");
        add("gfx.frames", null, 0, "dumpsys gfxinfo \"$1\" framestats\n", new Arg("PKG", PKG));
        add("gfx.info", null, 0, "dumpsys gfxinfo \"$1\"\n", new Arg("PKG", PKG));
        add("sf.timestats", null, 0, "dumpsys SurfaceFlinger --timestats\n");
        add("sf.timestats.enable", null, 0, "dumpsys SurfaceFlinger --timestats -clear -enable && echo NOW=enabled\n");
        add("sf.timestats.dump", null, 0, "dumpsys SurfaceFlinger --timestats -dump\n");
        add("sf.timestats.disable", null, 0, "dumpsys SurfaceFlinger --timestats -disable && echo NOW=disabled\n");
        add("game.modes", null, 0, "cmd game list-modes \"$1\"\n", new Arg("PKG", PKG));
        add("game.set", null, 0, "cmd game mode $2 \"$1\"\n", new Arg("PKG", PKG), new Arg("MODE", Pattern.compile("1|2|3")));
    }

    private static void add(String name, Arg rest, int restMax, String body, Arg... fixed) {
        if (ALL.put(name, new Script(name, fixed, rest, restMax, body)) != null) throw new IllegalStateException("two entries named " + name);
    }

    /** True when op is one of the catalog's entries. */
    static boolean has(String op) { return op != null && ALL.containsKey(op); }

    /** An entry's own text (without the arguments and the prelude). */
    static String text(String op) {
        Script s = op == null ? null : ALL.get(op);
        if (s == null) throw new Ops.Rejected("unknown operation " + op);
        return s.body;
    }

    /** Every entry's name, in catalog order. */
    static Set<String> names() { return Collections.unmodifiableSet(ALL.keySet()); }

    static boolean allowed(String op, String caller) {
        if (Ops.CORE.equals(caller)) return true;
        if (op == null || caller == null) return false;
        if (op.startsWith("qa.")) return false;   /* Self-Test taps the screen: Core only */
        if ("tune.probe".equals(op) || "gpu.info".equals(op) || "mem.top".equals(op)) return true;
        if (op.startsWith("tune.")) return Ops.GAMING.equals(caller) || Ops.PARALLEL.equals(caller);
        if (op.startsWith("mode.")) return Ops.CORE.equals(caller);
        /* Release RAM: Chat's Phone page and Free RAM before a model, Parallel's Doctor, Gaming; Core keeps what is never stopped */
        if ("apps.stop".equals(op) || "ram.move".equals(op)) return Ops.CHAT.equals(caller) || Ops.PARALLEL.equals(caller) || Ops.GAMING.equals(caller);
        if (op.startsWith("doctor.") || "pm.install".equals(op)
                || "logs.collect".equals(op) || "vm.grant".equals(op) || "vm.revoke".equals(op)) return Ops.PARALLEL.equals(caller);
        if (op.startsWith("iso.") || op.startsWith("rec.") || op.startsWith("fp.")
                || op.startsWith("app.") || op.startsWith("game.") || op.startsWith("gfx.") || op.startsWith("sf.")) return Ops.GAMING.equals(caller);
        return false;
    }

    /** Caller-aware entry point used by Ops; the unscoped overload is for catalog argument tests only. */
    static String command(String op, String[] args, String caller) {
        if (!allowed(op, caller)) throw new Ops.Rejected(op + ": this family app does not own the operation");
        return command(op, args);
    }

    /** The command for op with args; Ops.Rejected for an unknown entry, a wrong count or a value its pattern refuses. */
    static String command(String op, String[] args) {
        Script s = op == null ? null : ALL.get(op);
        if (s == null) throw new Ops.Rejected("unknown operation " + op);
        String[] a = args == null ? new String[0] : args;
        int n = s.fixed.length;
        boolean countOk = s.rest == null ? a.length == n : a.length > n && a.length <= n + s.restMax;
        if (!countOk) {
            throw new Ops.Rejected(s.rest == null ? op + " takes " + n + " arguments, not " + a.length
                : op + " takes " + (n + 1) + " to " + (n + s.restMax) + " arguments, not " + a.length);
        }
        StringBuilder b = new StringBuilder("set --");
        for (int i = 0; i < a.length; i++) {
            Arg want = i < n ? s.fixed[i] : s.rest;
            String v = a[i];
            if (v == null) throw new Ops.Rejected(op + ": " + want.name + " is missing");
            if (v.indexOf('\'') >= 0 || v.indexOf('\n') >= 0 || v.indexOf('\r') >= 0 || !want.ok.matcher(v).matches())
                throw new Ops.Rejected(op + ": not an allowed " + want.name + ": " + v);
            b.append(" '").append(v).append('\'');
        }
        return b.append('\n').append(PRELUDE).append(s.body).toString();
    }
}
