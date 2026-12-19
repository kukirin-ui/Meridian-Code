#!/bin/sh
# the hidden judge of c03-words: run from inside the project copy; exit 0 = resolved
T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT
cat > "$T/v.c" <<'EOF'
#include "lib.h"
int main(void) {
    if (count_words("") != 0 || count_words("a  b") != 2 || count_words(" lead") != 1 || count_words("one") != 1 || count_words("x y ") != 2) return 1;
    return 0;
}
EOF
cc -I. -o "$T/v" "$T/v.c" lib.c && "$T/v"
