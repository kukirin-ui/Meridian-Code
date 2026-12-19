#include <stdio.h>
#include <string.h>
#include "lib.h"

int main(void) {
    if (!is_digit('0')) { puts("is_digit('0') is 0"); return 1; }
    if (!is_digit('7') || is_digit('a')) return 1;
    puts("PASS");
    return 0;
}
