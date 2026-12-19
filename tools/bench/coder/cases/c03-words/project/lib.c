#include "lib.h"

/* the number of words in s, split by spaces */
int count_words(const char *s) {
    int n = 1;
    for (; *s; s++)
        if (*s == ' ') n++;
    return n;
}
