#include <stdio.h>
#include <string.h>
#include "lib.h"

int main(void) {
    char b[16];
    fmt_hms(3725, b);
    if (strcmp(b, "01:02:05") != 0) { printf("got %s\n", b); return 1; }
    puts("PASS");
    return 0;
}
