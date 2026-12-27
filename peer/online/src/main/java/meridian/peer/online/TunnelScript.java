package meridian.peer.online;

/**
 * The tunnel, in Termux: cloudflared's quick tunnel (no account; Cloudflare gives an address that lives as long as the program).
 * The script tells the gate the address and, every few seconds, that it still lives; when the gate does not answer any more, or the
 * job is stopped, both end. With no mirror chosen, pkg takes one of all by chance, and one that is half copied installs nothing
 * (seen on the S26): then this one package comes from Termux's own default server, and the owner's choice of mirror stays as it is.
 * A HOME of its own: with the owner's config.yml of another tunnel in place, a quick tunnel would not start.
 */
public final class TunnelScript {
    private TunnelScript() { }

    /** port: where the gate serves agents; script: where it hears this script, and only it */
    public static String text(int port, int script, String key) {
        if (port < 1 || port > 65535 || script < 1 || script > 65535 || !key.matches("[0-9a-f]{16,96}")) throw new IllegalArgumentException("port or key");
        return String.join("\n",
            "P=" + port + "; Q=" + script + "; K=" + key,
            "say() { curl -s -m 5 -o /dev/null -X POST -H \"X-Gate-Key: $K\" --data-raw \"$2\" \"http://127.0.0.1:$Q/.core/$1\"; }",
            LiveLog.forget() + "; C=; D=$(mktemp -d) || exit 1",
            "fin() { trap - EXIT INT TERM HUP; [ -z \"$C\" ] || kill \"$C\" 2>/dev/null; rm -rf \"$D\"; " + LiveLog.forget() + "; say end \"$1\"; exit 0; }",
            "trap 'fin \"The tunnel ended.\"' EXIT INT TERM HUP",
            "get() {",
            "  pkg install -y cloudflared; command -v cloudflared >/dev/null 2>&1 && return",
            "  . \"$PREFIX/etc/termux/mirrors/default\" && echo \"deb $MAIN stable main\" >\"$D/main.list\" || return",
            "  set -- -o Dir::Etc::sourcelist=\"$D/main.list\" -o Dir::Etc::sourceparts=/dev/null -o APT::Get::List-Cleanup=0",
            "  apt-get \"$@\" update && apt-get \"$@\" install -y cloudflared",
            "}",
            "if ! command -v cloudflared >/dev/null 2>&1; then",
            "  get </dev/null >\"$D/pkg\" 2>&1 & C=$!",
            "  while kill -0 \"$C\" 2>/dev/null; do say alive || fin; sleep 3; done; C=",
            "  command -v cloudflared >/dev/null 2>&1 || fin \"cloudflared could not be installed in Termux: $(grep '^E:' \"$D/pkg\" | tail -n 1 | cut -c 1-180)\"",
            "fi",
            "HOME=\"$D\" cloudflared tunnel --no-autoupdate --url \"http://127.0.0.1:$P\" >\"$D/log\" 2>&1 & C=$!",
            "A=",
            "while kill -0 \"$C\" 2>/dev/null; do",
            "  [ -n \"$A\" ] || A=$(grep -oE 'https://[a-z0-9-]+\\.trycloudflare\\.com' \"$D/log\" | grep -v '^https://api\\.' | head -n 1)",
            "  if [ -n \"$A\" ]; then say address \"$A\" || fin; sleep 5; else say alive || fin; sleep 1; fi",
            "done",
            "C=; fin \"The tunnel ended: $(grep -iE 'ERR|fail|refused' \"$D/log\" | tail -n 1 | sed 's/^[0-9TZ:.-]* *//' | cut -c 1-180)\"");
    }
}
