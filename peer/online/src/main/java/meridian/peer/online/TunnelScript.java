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
            /* the way to Cloudflare is tried before an agent hears the address: on the owner's 5G about every second call came back as
               502 and never reached the phone (29 December). Ten requests from outside; when two or more fail, the other protocol */
            "go() { A=; : >\"$D/log\"; HOME=\"$D\" cloudflared tunnel --no-autoupdate $1 --url \"http://127.0.0.1:$P\" >>\"$D/log\" 2>&1 & C=$!; }",
            "find() { [ -n \"$A\" ] || A=$(grep -oE 'https://[a-z0-9-]+\\.trycloudflare\\.com' \"$D/log\" | grep -v '^https://api\\.' | head -n 1); }",
            "one() { case $(curl -s -m 5 --doh-url https://1.1.1.1/dns-query -o /dev/null -w '%{http_code}' \"$A/\") in 000|502|504|52?|530) return 1;; esac; }",
            /* Cloudflare writes the new name down late since 15 December (cloudflared issue 1835: half a minute to 14 minutes, once 22).
               The tunnel stands meanwhile; a second one would only begin the wait again. So the name is waited for, and an agent hears
               the address when it can be reached. No answer from the name service at all: not waited for */
            /* "Answer", never "data": a name nobody knows comes back with the zone's own record, which has "data" too (30 December: the wait
               ended at once and a second tunnel began it again) */
            "named() { R=$(curl -s -m 5 \"https://dns.google/resolve?name=${A#https://}&type=A\"); case $R in *'\"Answer\"'*) return 0;; *'\"Status\"'*) return 1;; esac; }",
            "await() { W=0; while kill -0 \"$C\" 2>/dev/null && ! named; do say naming $W || fin; I=0; while [ $I -lt \"$E\" ]; do I=$((I+1)); W=$((W+1)); sleep 1; done; done; say naming; say note \"the name was known after $W s\"; }",
            /* a fresh tunnel may answer 530 for half a minute more */
            "count() { await; BAD=0; I=0; while [ $I -lt 45 ] && ! one; do I=$((I+1)); say alive || fin; sleep 1; done; [ $I -lt 45 ] || { BAD=$T; return; }",
            "  I=0; while [ $I -lt \"$T\" ]; do I=$((I+1)); one || BAD=$((BAD+1)); [ $((I % 3)) != 0 ] || say alive || fin; done; }",
            "T=${MERIDIAN_TUNNEL_TRY:-10}; E=${MERIDIAN_NAME_EVERY:-10}; HOW=quic; BAD=0; go",
            "if [ \"$T\" -gt 0 ]; then",
            "  while kill -0 \"$C\" 2>/dev/null; do find; [ -z \"$A\" ] || break; say alive || fin; sleep 1; done",
            "  [ -z \"$A\" ] || count; WAS=\"quic: $BAD of $T failed\"",
            "  if [ -n \"$A\" ] && [ $BAD -ge 2 ]; then",
            "    kill \"$C\"; wait \"$C\" 2>/dev/null; HOW=http2; go '--protocol http2'",
            "    while kill -0 \"$C\" 2>/dev/null; do find; [ -z \"$A\" ] || break; say alive || fin; sleep 1; done; [ -z \"$A\" ] || count; WAS=\"$WAS; http2: $BAD of $T failed\"",
            "  fi; say note \"$WAS\"",
            "fi; N=0; LOST=0; SEEN=0",
            "while kill -0 \"$C\" 2>/dev/null; do",
            "  find; if [ -n \"$A\" ]; then say address \"$A\" || fin; sleep 5; else say alive || fin; sleep 1; fi",
            "  N=$((N+1)); if [ -n \"$A\" ] && [ \"$T\" -gt 0 ] && [ $((N % 12)) = 0 ]; then SEEN=$((SEEN+1)); one || { LOST=$((LOST+1)); say note \"$HOW: $LOST of $SEEN looks from outside failed, the last now: $(tail -n 1 \"$D/log\" | cut -c 1-160)\"; }; fi",
            "done",
            "C=; fin \"The tunnel ended: $(grep -iE 'ERR|fail|refused' \"$D/log\" | tail -n 1 | sed 's/^[0-9TZ:.-]* *//' | cut -c 1-180)\"");
    }
}
