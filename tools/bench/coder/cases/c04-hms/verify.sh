#!/bin/sh
# the hidden judge of c04-hms: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cat > "$T/v.c" <<'EOF'
#include "lib.h"
#include <string.h>
int main(void) {
    char b[16];
    fmt_hms(3725, b); if (strcmp(b, "01:02:05")) return 1;
    fmt_hms(0, b); if (strcmp(b, "00:00:00")) return 1;
    fmt_hms(86399, b); if (strcmp(b, "23:59:59")) return 1;
    return 0;
}
EOF
cc -I. -o "$T/v" "$T/v.c" lib.c && "$T/v"
