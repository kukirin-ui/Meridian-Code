#include <string.h>
#include "lib.h"

/* reverses s in place */
void reverse(char *s) {
    size_t i = 0, j = strlen(s);
    while (i < j) {
        char t = s[i];
        s[i] = s[j];
        s[j] = t;
        i++;
        j--;
    }
}
