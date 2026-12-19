#include <stdio.h>
#include <string.h>
#include "lib.h"

int main(void) {
    if (count_words("hello world") != 2) return 1;
    puts("PASS");
    return 0;
}
