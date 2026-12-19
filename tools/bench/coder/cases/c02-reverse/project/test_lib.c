#include <stdio.h>
#include <string.h>
#include "lib.h"

int main(void) {
    char s[] = "abc";
    reverse(s);
    if (strcmp(s, "cba") != 0) { printf("got '%s'\n", s); return 1; }
    puts("PASS");
    return 0;
}
