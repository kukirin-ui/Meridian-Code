#!/bin/sh
# the hidden judge of c01-digit: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cat > "$T/v.c" <<'EOF'
#include "lib.h"
#include <string.h>
int main(void) {
    if (!is_digit('0') || !is_digit('9') || is_digit('/') || is_digit(':') || is_digit('a')) return 1;
    return 0;
}
EOF
cc -I. -o "$T/v" "$T/v.c" lib.c && "$T/v"
