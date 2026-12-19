#!/bin/sh
# the hidden judge of c02-reverse: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cat > "$T/v.c" <<'EOF'
#include "lib.h"
#include <string.h>
int main(void) {
    char a[] = "abc", b[] = "ab", c[] = "", d[] = "x";
    reverse(a); reverse(b); reverse(c); reverse(d);
    if (strcmp(a, "cba") || strcmp(b, "ba") || strcmp(c, "") || strcmp(d, "x")) return 1;
    return 0;
}
EOF
cc -I. -o "$T/v" "$T/v.c" lib.c && "$T/v"
