package meridian.peer.online;

/**
 * The tunnel, in Termux: cloudflared's quick tunnel (no account; Cloudflare gives an address that lives as long as the program).
 * The script tells the gate the address and, every few seconds, that it still lives; when the gate does not answer any more, or the
 * job is stopped, both end. A HOME of its own: with the owner's config.yml of another tunnel in place, a quick tunnel would not start.
 */
public final class TunnelScript {
    private TunnelScript() { }

    public static String text(int port, String key) {
        if (port < 1 || port > 65535 || !key.matches("[0-9a-f]{16,96}")) throw new IllegalArgumentException("port or key");
        return String.join("\n",
            "P=" + port + "; K=" + key,
            "say() { curl -s -m 5 -o /dev/null -X POST -H \"X-Gate-Key: $K\" --data-binary \"$2\" \"http://127.0.0.1:$P/.core/$1\"; }",
            "C=; D=$(mktemp -d) || exit 1",
            "fin() { trap - EXIT INT TERM HUP; [ -z \"$C\" ] || kill \"$C\" 2>/dev/null; rm -rf \"$D\"; say end \"$1\"; exit 0; }",
            "trap 'fin \"The tunnel ended.\"' EXIT INT TERM HUP",
            "if ! command -v cloudflared >/dev/null 2>&1; then",
            "  pkg install -y cloudflared </dev/null >\"$D/pkg\" 2>&1 & C=$!",
            "  while kill -0 \"$C\" 2>/dev/null; do say alive || fin; sleep 3; done; C=",
            "  command -v cloudflared >/dev/null 2>&1 || fin \"cloudflared could not be installed in Termux: $(tail -n 1 \"$D/pkg\")\"",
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
