package meridian.peer.online;

/**
 * What an agent's command does, for the owner to see in Termux while it runs. A command of an agent has no window of its own, so
 * Termux looked as if nothing happened (the owner, 27 December 2026). Each one now writes its first line, its output and its end
 * into one file too, and a session named after the agent shows that file as it grows. The file is the owner's (his Termux, mode
 * 700), starts empty with each online access and is deleted when it ends (TunnelScript): no trace of a visit stays.
 */
public final class LiveLog {
    private LiveLog() { }
    static final String DIR = "$HOME/.meridian/agent";

    /** the command with its two outputs going where they went before and into the file as well; its exit code stays its own */
    public static String wrap(String client, String command) {
        String first = command.trim().split("\n", 2)[0]; if (first.length() > 160) first = first.substring(0, 160) + "…";
        return "MD=\"" + DIR + "\"; mkdir -p \"$MD\"; chmod 700 \"$MD\"; ML=\"$MD/live.log\"; MT=$(date +%s)\n"
            + "printf '\\n\\033[36m> %s  %s\\033[0m\\n%s\\n' \"$(date +%H:%M:%S)\" " + quote(client) + " " + quote(first) + " >> \"$ML\"\n"
            + "(\n" + command + "\n) > >(tee -a \"$ML\") 2> >(tee -a \"$ML\" >&2); MC=$?; sleep 0.2\n"
            + "if [ $MC -eq 0 ]; then printf '\\033[32mdone in %s s\\033[0m\\n' \"$(($(date +%s) - MT))\"; else printf '\\033[33mended with %s after %s s\\033[0m\\n' $MC \"$(($(date +%s) - MT))\"; fi >> \"$ML\"\n"
            + "exit $MC";
    }

    /** the session that shows the file; it ends with the online access, or with Ctrl-C */
    public static String watch(String client) {
        return "MD=\"" + DIR + "\"; mkdir -p \"$MD\"; chmod 700 \"$MD\"; ML=\"$MD/live.log\"; touch \"$ML\" \"$MD/open\"\n"
            + "printf '\\033]0;%s\\007\\033[1m%s in Termux, live\\033[0m\\nEach command stands here with its output. What you type here does not reach it.\\nCtrl-C closes this window; the work goes on.\\n' " + quote(client) + " " + quote(client) + "\n"
            + "tail -n 200 -F \"$ML\" 2>/dev/null & MP=$!; trap 'kill $MP 2>/dev/null; exit 0' INT TERM HUP\n"
            + "while [ -e \"$MD/open\" ] && kill -0 $MP 2>/dev/null; do sleep 2; done; kill $MP 2>/dev/null; echo; echo 'Online access ended.'";
    }
    /** one line for the tunnel's script: nothing of this visit stays */
    static String forget() { return "rm -rf \"" + DIR + "\""; }

    private static String quote(String s) { return "'" + s.replace("'", "'\\''") + "'"; }
}
